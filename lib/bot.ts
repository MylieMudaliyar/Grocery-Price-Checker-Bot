/**
 * Bot conversation logic for the WhatsApp integration.
 * Sessions are stored in-memory keyed by phone number.
 * For multi-instance deployments replace the Map with Redis.
 */
import { Country, SearchResponse } from './types';
import { INDIA_CITIES } from './platforms';
import { searchPrices } from './search';
import { sendText, sendButtons, sendList } from './whatsapp';

// ── Session ────────────────────────────────────────────────────────────────────

type BotState = 'select-location' | 'ready' | 'searching';

interface Session {
  state: BotState;
  country?: Country;
  location?: string;
}

const sessions = new Map<string, Session>();

function getSession(phone: string): Session {
  if (!sessions.has(phone)) sessions.set(phone, { state: 'select-location', country: 'india' });
  return sessions.get(phone)!;
}

function updateSession(phone: string, patch: Partial<Session>) {
  sessions.set(phone, { ...getSession(phone), ...patch });
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const CURRENCY = { india: '₹', us: '$' } as const;

function formatResults(response: SearchResponse, country: Country): string {
  const cur = CURRENCY[country];
  const uniqueItems = [...new Set(response.results.map((r) => r.item))];
  const lines: string[] = ['🛒 *Price Comparison*', ''];

  for (const item of uniqueItems) {
    const platformResults = response.results.filter((r) => r.item === item);
    const prices = platformResults
      .map((r) => r.cheapestPrice)
      .filter((p): p is number => p !== null);
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;

    lines.push(`*${item}*`);
    for (const r of platformResults) {
      if (r.error || r.cheapestPrice === null) {
        lines.push(`${r.emoji} ${r.platformName.padEnd(16)}not found`);
      } else {
        const best = r.cheapestPrice === minPrice ? ' ⭐' : '';
        lines.push(
          `${r.emoji} ${r.platformName.padEnd(16)}${cur}${r.cheapestPrice.toFixed(2)}${best}  ${r.deliveryTime}`,
        );
      }
    }
    lines.push('');
  }

  const found = response.cartTotals.filter((t) => t.itemsFound > 0);
  if (found.length > 0) {
    lines.push('━━━━━━━━━━━━');
    lines.push('🛒 *Cheapest Cart*');
    found.forEach((t, i) => {
      lines.push(
        `${i + 1}. ${t.emoji} ${t.platformName.padEnd(14)} ${cur}${t.total.toFixed(2)}${i === 0 ? ' ✨' : ''}  (${t.itemsFound}/${uniqueItems.length} items)`,
      );
    });
  }

  return lines.join('\n');
}

// ── Step handlers ──────────────────────────────────────────────────────────────

async function askLocation(phone: string, _country: Country = 'india') {
  updateSession(phone, { state: 'select-location', country: 'india' });
  await sendList(
    phone,
    "Hi! 👋 I compare grocery prices across Blinkit & Zepto.\n\n📍 Pick your city, or *reply with your 6-digit pincode* directly:",
    'Choose City',
    INDIA_CITIES.map((c) => ({ id: c, title: c })),
  );
}

async function confirmLocation(phone: string, location: string) {
  const session = getSession(phone);
  updateSession(phone, { state: 'ready', location });

  const platforms = session.country === 'india'
    ? 'Blinkit & Zepto'
    : 'Blinkit & Zepto';

  await sendText(
    phone,
    `📍 Location set to *${location}*\n\nI'll compare prices on *${platforms}*.\n\nJust send your grocery list (comma-separated):\n_e.g. milk, eggs, bread, onions_`,
  );
}

async function handleSearch(phone: string, session: Session, query: string) {
  const items = query.split(',').map((s) => s.trim()).filter(Boolean);

  if (items.length === 0) {
    await sendText(phone, 'Please send a comma-separated grocery list.\n\n_e.g. milk, eggs, bread, onions_');
    return;
  }
  if (items.length > 8) {
    await sendText(phone, '⚡ Max 8 items at a time to keep results fast!');
    return;
  }

  const invalid = items.filter(item =>
    item.length < 2 || /^\d+$/.test(item) || !/[aeiouAEIOU]/.test(item),
  );
  if (invalid.length > 0) {
    await sendText(
      phone,
      `❌ "${invalid.join('", "')}" doesn't look like a grocery item.\n\nPlease send real item names, e.g:\n_milk, eggs, bread, onions_`,
    );
    return;
  }

  updateSession(phone, { state: 'searching' });
  await sendText(
    phone,
    `🔍 Searching prices for *${items.join(', ')}* in *${session.location}*…\n\nThis can take up to 60 seconds ⏳`,
  );

  try {
    const response = await searchPrices(session.country!, items, session.location!);
    await sendText(phone, formatResults(response, session.country!));
    await sendText(
      phone,
      '✅ Send another grocery list to compare again.\n\nOr send */location* to change your area.',
    );
  } catch (err) {
    await sendText(
      phone,
      `Sorry, something went wrong 😕\n\n${err instanceof Error ? err.message : 'Please try again.'}`,
    );
  } finally {
    updateSession(phone, { state: 'ready' });
  }
}

// ── Main entry point ──────────────────────────────────────────────────────────

/**
 * Process an incoming WhatsApp message.
 * @param phone  Sender's phone number (e.g. "919876543210")
 * @param text   Raw message text (for text messages)
 * @param replyId  Button/list reply ID (for interactive messages)
 */
export async function handleBotMessage(
  phone: string,
  text: string,
  replyId?: string,
) {
  const session = getSession(phone);
  const input = (replyId || text).trim();
  const lower = input.toLowerCase();

  // ── Global commands ────────────────────────────────────────────────────────
  if (lower === '/start' || lower === 'hi' || lower === 'hello' || lower === 'start') {
    return askLocation(phone);
  }
  if (lower === '/location' || lower === 'change location') {
    return askLocation(phone);
  }
  if (lower === '/end' || lower === 'bye' || lower === 'goodbye' || lower === 'end chat') {
    sessions.delete(phone);
    return sendText(phone, "Thanks for using Grocery Price Bot! 👋\n\nHope you found a great deal. See you next time! 🛒\n\n_Send *hi* anytime to start again._");
  }

  // ── State machine ──────────────────────────────────────────────────────────
  switch (session.state) {
    case 'select-location': {
      const isIndiaPincode = /^\d{6}$/.test(input);
      const isCity         = INDIA_CITIES.includes(input as typeof INDIA_CITIES[number]);

      if (isIndiaPincode || isCity || replyId) {
        return confirmLocation(phone, replyId || input);
      }

      // Unrecognised input — re-prompt
      return askLocation(phone);
    }

    case 'ready': {
      return handleSearch(phone, session, input);
    }

    case 'searching': {
      await sendText(phone, '⏳ Still fetching prices, please wait…');
      return;
    }
  }
}
