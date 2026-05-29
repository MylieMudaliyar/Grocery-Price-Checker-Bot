'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { SearchResponse, PlatformResult } from '@/lib/types';
import { INDIA_CITIES } from '@/lib/platforms';

// ── Types ─────────────────────────────────────────────────────────────────────

type ChatState = 'demo-prompt' | 'select-location' | 'ready' | 'searching' | 'ended';

interface UserMsg   { id: string; from: 'user';   text: string; time: Date }
interface BotText   { id: string; from: 'bot';    kind: 'text';    text: string; time: Date }
interface BotTyping { id: string; from: 'bot';    kind: 'typing';               time: Date }
interface BotResult { id: string; from: 'bot';    kind: 'results'; response: SearchResponse; items: string[]; location: string; isDemo?: boolean; time: Date }
type Message = UserMsg | BotText | BotTyping | BotResult;

function uid() { return Math.random().toString(36).slice(2); }
function fmtTime(d: Date) { return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

/** Returns the invalid items in a list, or empty array if all look like real grocery items. */
function findInvalidItems(items: string[]): string[] {
  return items.filter(item => {
    if (item.length < 2) return true;                          // too short
    if (/^\d+$/.test(item)) return true;                       // purely numeric
    if (!/[aeiouAEIOU]/.test(item)) return true;               // no vowels (random consonants)
    return false;
  });
}

// ── Demo data ─────────────────────────────────────────────────────────────────

const DEMO_RESPONSE: SearchResponse = {
  fetchedAt: new Date().toISOString(),
  results: [
    { platformId: 'blinkit', platformName: 'Blinkit', emoji: '🟡', color: '#1E1E1E', item: 'milk',
      products: [{ name: 'Amul Taaza Milk 500ml', price: 28, mrp: 30, currency: 'INR', unit: '500ml', inStock: true, imageUrl: '' }],
      cheapestPrice: 28, error: null, deliveryTime: '10–20 min', deliveryFee: 0 },
    { platformId: 'zepto', platformName: 'Zepto', emoji: '🟣', color: '#ffffff', item: 'milk',
      products: [{ name: 'Amul Taaza Milk 500ml', price: 30, mrp: 30, currency: 'INR', unit: '500ml', inStock: true, imageUrl: '' }],
      cheapestPrice: 30, error: null, deliveryTime: '10–15 min', deliveryFee: 0 },
    { platformId: 'blinkit', platformName: 'Blinkit', emoji: '🟡', color: '#1E1E1E', item: 'eggs',
      products: [{ name: 'Farm Fresh Eggs', price: 89, mrp: 95, currency: 'INR', unit: '12 pcs', inStock: true, imageUrl: '' }],
      cheapestPrice: 89, error: null, deliveryTime: '10–20 min', deliveryFee: 0 },
    { platformId: 'zepto', platformName: 'Zepto', emoji: '🟣', color: '#ffffff', item: 'eggs',
      products: [{ name: 'Country Eggs', price: 84, mrp: 90, currency: 'INR', unit: '12 pcs', inStock: true, imageUrl: '' }],
      cheapestPrice: 84, error: null, deliveryTime: '10–15 min', deliveryFee: 0 },
  ],
  cartTotals: [
    { platformId: 'zepto',   platformName: 'Zepto',   emoji: '🟣', total: 114, itemsFound: 2 },
    { platformId: 'blinkit', platformName: 'Blinkit', emoji: '🟡', total: 117, itemsFound: 2 },
  ],
};

// ── Sub-components ────────────────────────────────────────────────────────────

function TypingBubble() {
  return (
    <div className="flex items-end gap-2 mb-2">
      <div className="w-8 h-8 rounded-full bg-[#25d366] flex items-center justify-center text-sm shrink-0">🛒</div>
      <div className="bg-white rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
        <div className="flex gap-1 items-center h-4">
          {[0, 1, 2].map(i => (
            <span key={i} className="w-2 h-2 rounded-full bg-gray-400 animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ItemRow({ result, isBest }: { result: PlatformResult; isBest: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div
        className="flex items-center gap-2 py-1.5 cursor-pointer hover:bg-gray-50 rounded px-1 -mx-1 transition-colors"
        onClick={() => result.products.length > 0 && setOpen(o => !o)}
      >
        <span className="text-sm">{result.emoji}</span>
        <span className="text-xs text-gray-600 w-16 sm:w-28 shrink-0">{result.platformName}</span>
        {result.error ? (
          <span className="text-xs text-gray-400 italic">unavailable</span>
        ) : result.cheapestPrice === null ? (
          <span className="text-xs text-gray-400 italic">not found</span>
        ) : (
          <>
            <span className={`text-xs font-bold ${isBest ? 'text-green-700' : 'text-gray-800'}`}>
              ₹{result.cheapestPrice.toFixed(2)}
            </span>
            {isBest && <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-medium">best</span>}
          </>
        )}
        <span className="ml-auto text-xs text-gray-400">{result.deliveryTime}</span>
        {result.products.length > 0 && (
          <span className="text-gray-300 text-xs">{open ? '▲' : '▼'}</span>
        )}
      </div>
      {open && result.products.length > 0 && (
        <div className="ml-6 mb-1 space-y-1 border-l-2 border-gray-100 pl-3">
          {result.products.slice(0, 4).map((p, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-gray-600">
              {p.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.imageUrl} alt="" className="w-7 h-7 object-contain rounded bg-white border border-gray-100 shrink-0"
                  onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              )}
              <span className="flex-1 truncate">{p.name}{p.unit ? ` — ${p.unit}` : ''}</span>
              <span className="font-medium shrink-0">
                {p.price !== null ? `₹${p.price.toFixed(2)}` : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const PLATFORM_ORDER_URL: Record<string, (items: string[]) => string> = {
  blinkit: (items) => `https://blinkit.com/s/?q=${encodeURIComponent(items[0] ?? '')}`,
  zepto:   (items) => `https://www.zeptonow.com/search?query=${encodeURIComponent(items[0] ?? '')}`,
};

function ResultsBubble({ response, items, location, isDemo }: {
  response: SearchResponse; items: string[]; location: string; isDemo?: boolean;
}) {
  const uniqueItems = [...new Set(response.results.map(r => r.item))];

  return (
    <div className="bg-white rounded-2xl rounded-bl-sm shadow-sm overflow-hidden w-full" style={{ maxWidth: 'min(24rem, calc(100vw - 4rem))' }}>
      {/* Demo banner */}
      {isDemo && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 flex items-center gap-1.5">
          <span className="text-amber-500 text-xs">⚠️</span>
          <span className="text-amber-700 text-xs font-medium">Sample data only — not real prices</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-[#075e54] px-4 py-2.5 flex items-center gap-2">
        <span className="text-white text-sm font-semibold">Price Comparison</span>
        <span className="text-green-200 text-xs ml-auto">📍 {location}</span>
      </div>

      {/* Per-item results */}
      <div className="divide-y divide-gray-100">
        {uniqueItems.map(item => {
          const platformResults = response.results.filter(r => r.item === item);
          const prices = platformResults.map(r => r.cheapestPrice).filter((p): p is number => p !== null);
          const minPrice = prices.length > 0 ? Math.min(...prices) : null;

          return (
            <div key={item} className="px-4 py-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 capitalize">{item}</p>
              {platformResults.map(r => (
                <ItemRow key={r.platformId} result={r} isBest={r.cheapestPrice !== null && r.cheapestPrice === minPrice} />
              ))}
            </div>
          );
        })}
      </div>

      {/* Cart totals */}
      {response.cartTotals.length > 0 && (
        <div className="bg-gray-50 border-t border-gray-100 px-4 py-3">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Total cart</p>
          {response.cartTotals.filter(t => t.itemsFound > 0).map((t, i) => {
            const orderUrl = PLATFORM_ORDER_URL[t.platformId]?.(items);
            return (
              <div key={t.platformId} className="flex items-center gap-1.5 text-sm mb-2 flex-wrap">
                <span>{t.emoji}</span>
                <span className="text-gray-700 flex-1 min-w-0 truncate">{t.platformName}</span>
                <span className={`font-bold shrink-0 ${i === 0 ? 'text-green-700' : 'text-gray-600'}`}>
                  ₹{t.total.toFixed(2)}
                </span>
                {i === 0 && <span className="text-xs text-green-600">✨</span>}
                <span className="text-xs text-gray-400 shrink-0">{t.itemsFound}/{items.length}</span>
                {orderUrl && (
                  <a href={orderUrl} target="_blank" rel="noopener noreferrer"
                    className={`text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors shrink-0 min-h-[2rem] flex items-center ${
                      i === 0
                        ? 'bg-[#075e54] text-white border-[#075e54] hover:bg-[#128c7e]'
                        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                    }`}>
                    Order →
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer */}
      <div className="px-4 py-2 border-t border-gray-100">
        <p className="text-xs text-gray-400">
          <span suppressHydrationWarning>Updated {new Date(response.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          · Tap platform row to expand products
        </p>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    { id: uid(), from: 'bot', kind: 'text', time: new Date(),
      text: "Hi! 👋 I compare grocery prices across *Blinkit* and *Zepto* in real time.\n\nWant to see a quick demo first?" },
  ]);
  const [state, setState] = useState<ChatState>('demo-prompt');
  const [location, setLocation] = useState<string>('');
  const [customPin, setCustomPin] = useState('');
  const [inputText, setInputText] = useState('');
  const [demoPlaying, setDemoPlaying] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  const displayLocation = customPin.trim() || location;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Demo playback ──────────────────────────────────────────────────────────
  function playDemo() {
    setState('select-location'); // state ready for after demo
    setDemoPlaying(true);
    pushMsg({ id: uid(), from: 'user', text: '👀 Yes, show me!', time: new Date() });

    const t = new Date();
    const add = (msg: Message) => setMessages(prev => [
      ...prev.filter(m => !(m.from === 'bot' && (m as BotTyping).kind === 'typing')),
      msg,
    ]);
    const typing = () => setMessages(prev => [
      ...prev.filter(m => !(m.from === 'bot' && (m as BotTyping).kind === 'typing')),
      { id: uid(), from: 'bot', kind: 'typing', time: new Date() } as BotTyping,
    ]);

    const steps: [number, () => void][] = [
      [400,  typing],
      [1000, () => add({ id: uid(), from: 'bot', kind: 'text', time: t,
                text: "Sure! Here's how it works 👇\n\n*Step 1:* Pick a city — or type your *6-digit pincode* for your exact area. Prices vary by location!" })],
      [2000, () => add({ id: uid(), from: 'user', text: '📍 Bangalore', time: t })],
      [2600, typing],
      [3200, () => add({ id: uid(), from: 'bot', kind: 'text', time: t,
                text: "📍 Location set to *Bangalore* ✓\n\n*Step 2:* Type the items you want — comma separated. I'll search both Blinkit & Zepto simultaneously:" })],
      [4200, () => add({ id: uid(), from: 'user', text: 'milk, eggs', time: t })],
      [4800, typing],
      [6600, () => add({ id: uid(), from: 'bot', kind: 'results', response: DEMO_RESPONSE,
                items: ['milk', 'eggs'], location: 'Bangalore', isDemo: true, time: t })],
      [7300, () => add({ id: uid(), from: 'bot', kind: 'text', time: t,
                text: "*Step 3:* Results are in! Tap *Order →* next to the cheapest platform to go straight there and place your order.\n\n_(Note: demo prices above are illustrative — your real search fetches live prices from the app)_\n\nNow *your turn* 👇" })],
      [7900, () => setDemoPlaying(false)],
    ];

    const timers = steps.map(([delay, fn]) => setTimeout(fn, delay));
    // no cleanup needed — component stays mounted
    void timers;
  }

  function skipDemo() {
    pushMsg({ id: uid(), from: 'user', text: 'Skip', time: new Date() });
    setTimeout(() => {
      pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
        text: "No problem! 📍 Pick your city or enter a pincode to get started:" });
      setState('select-location');
    }, 400);
  }

  const pushMsg = useCallback((msg: Message) => {
    setMessages(prev => [
      ...prev.filter(m => !(m.from === 'bot' && (m as BotTyping).kind === 'typing')),
      msg,
    ]);
  }, []);

  const showTyping = useCallback(() => {
    setMessages(prev => [
      ...prev.filter(m => !(m.from === 'bot' && (m as BotTyping).kind === 'typing')),
      { id: uid(), from: 'bot', kind: 'typing', time: new Date() } as BotTyping,
    ]);
  }, []);

  // ── Location selection ─────────────────────────────────────────────────────
  function confirmLocation(loc: string) {
    setLocation(loc);
    if (/^\d/.test(loc)) setCustomPin(loc);

    pushMsg({ id: uid(), from: 'user', text: `📍 ${loc}`, time: new Date() });

    setTimeout(() => {
      showTyping();
      setTimeout(() => {
        setState('ready');
        pushMsg({
          id: uid(), from: 'bot', kind: 'text', time: new Date(),
          text: `All set! 🎉 I'll compare prices on *Blinkit & Zepto*.\n\nJust type your grocery list (comma-separated) and send:`,
        });
        inputRef.current?.focus();
      }, 600);
    }, 300);
  }

  // ── Location command ───────────────────────────────────────────────────────
  function handleLocationCommand() {
    setInputText('');
    setLocation('');
    setCustomPin('');
    setState('select-location');
    pushMsg({ id: uid(), from: 'user', text: '/location', time: new Date() });
    setTimeout(() => {
      showTyping();
      setTimeout(() => {
        pushMsg({
          id: uid(), from: 'bot', kind: 'text', time: new Date(),
          text: 'Sure! Pick a city or type your pincode 👇',
        });
      }, 500);
    }, 100);
  }

  // ── Grocery search ─────────────────────────────────────────────────────────
  async function handleSend() {
    const text = inputText.trim();
    if (!text) return;

    if (text.toLowerCase() === '/location') {
      handleLocationCommand();
      return;
    }

    if (state === 'select-location') {
      setInputText('');
      confirmLocation(text);
      return;
    }

    if (state !== 'ready') return;

    const items = text.split(',').map(s => s.trim()).filter(Boolean);
    if (items.length > 8) {
      pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
        text: 'Please keep it to 8 items at a time so results load fast! ⚡' });
      return;
    }

    const invalid = findInvalidItems(items);
    if (invalid.length > 0) {
      pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
        text: `❌ "${invalid.join('", "')}" doesn't look like a grocery item.\n\nPlease type real item names like:\n_milk, eggs, bread, onions_` });
      return;
    }

    setInputText('');
    pushMsg({ id: uid(), from: 'user', text, time: new Date() });
    setState('searching');
    showTyping();

    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: 'india', items, location: displayLocation }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error((json as { error?: string }).error ?? `Error ${res.status}`);
      }

      const data: SearchResponse = await res.json();
      pushMsg({ id: uid(), from: 'bot', kind: 'results', response: data, items, location: displayLocation, time: new Date() });
      setState('ready');

      setTimeout(() => {
        pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
          text: 'Want to compare something else? Just type another list! 👇\n\nOr type */location* to change your area.' });
      }, 500);

    } catch (err) {
      pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
        text: `Sorry, something went wrong 😕\n\n${err instanceof Error ? err.message : 'Please try again.'}` });
      setState('ready');
    }
  }

  function handleEndChat() {
    pushMsg({ id: uid(), from: 'user', text: 'End chat', time: new Date() });
    setTimeout(() => {
      showTyping();
      setTimeout(() => {
        setState('ended');
        pushMsg({ id: uid(), from: 'bot', kind: 'text', time: new Date(),
          text: "Thanks for using Grocery Price Bot! 👋\n\nHope you found a great deal. See you next time! 🛒" });
      }, 600);
    }, 200);
  }

  function handleRestart() {
    setMessages([]);
    setState('demo-prompt');
    setLocation('');
    setCustomPin('');
    setInputText('');
    setDemoPlaying(false);
    setTimeout(() => {
      setMessages([{
        id: uid(), from: 'bot', kind: 'text', time: new Date(),
        text: "Hi! 👋 I compare grocery prices across *Blinkit* and *Zepto* in real time.\n\nWant to see a quick demo first?",
      }]);
    }, 0);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  const inputPlaceholder =
    state === 'demo-prompt'     ? 'Tap a button above ↑' :
    demoPlaying                 ? 'Watch the demo…' :
    state === 'select-location' ? 'Type pincode or city name…' :
    state === 'searching'       ? 'Fetching prices…' :
    state === 'ended'           ? 'Chat ended' :
                                  'e.g. milk, eggs, bread, onions';

  return (
    <div className="flex flex-col h-[100dvh] max-w-lg mx-auto bg-[#e5ddd5] relative">

      {/* ── Header ── */}
      <div className="bg-[#075e54] text-white px-4 py-3 flex items-center gap-2 shadow-md shrink-0 z-10">
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#25d366] flex items-center justify-center text-lg sm:text-xl shrink-0">🛒</div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm leading-tight">Grocery Price Bot</p>
          <p className="text-xs text-green-200 truncate">
            {displayLocation ? `🇮🇳 ${displayLocation} · Blinkit, Zepto` : 'Online'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {displayLocation && state !== 'ended' && (
            <button onClick={handleLocationCommand}
              className="text-green-200 hover:text-white text-xs underline py-1 px-1">
              change
            </button>
          )}
          {state === 'ended' ? (
            <button onClick={handleRestart}
              className="text-xs font-medium bg-[#25d366] text-white px-3 py-1.5 rounded-full hover:bg-green-400 transition-colors whitespace-nowrap">
              New chat
            </button>
          ) : (
            state !== 'demo-prompt' && (
              <button onClick={handleEndChat}
                className="text-xs text-red-300 hover:text-red-200 underline py-1 px-1 whitespace-nowrap">
                End chat
              </button>
            )
          )}
        </div>
      </div>

      {/* ── Chat area ── */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {messages.map(msg => {
          if (msg.from === 'bot' && (msg as BotTyping).kind === 'typing') {
            return <TypingBubble key={msg.id} />;
          }

          if (msg.from === 'user') {
            const m = msg as UserMsg;
            return (
              <div key={m.id} className="flex justify-end mb-2">
                <div className="bg-[#dcf8c6] rounded-2xl rounded-br-sm px-4 py-2 shadow-sm max-w-[80%]">
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{m.text}</p>
                  <p className="text-right text-xs text-gray-400 mt-0.5" suppressHydrationWarning>{fmtTime(m.time)}</p>
                </div>
              </div>
            );
          }

          if (msg.from === 'bot' && (msg as BotText).kind === 'text') {
            const m = msg as BotText;
            const isLastBotText = m === messages.filter(x => x.from === 'bot' && (x as BotText).kind === 'text').at(-1);
            return (
              <div key={m.id} className="flex items-end gap-2 mb-2">
                <div className="w-8 h-8 rounded-full bg-[#25d366] flex items-center justify-center text-sm shrink-0">🛒</div>
                <div className="max-w-[85%]">
                  <div className="bg-white rounded-2xl rounded-bl-sm px-4 py-2.5 shadow-sm">
                    <p className="text-sm text-gray-800 whitespace-pre-wrap">
                      {m.text.split(/\*(.*?)\*/g).map((part, i) =>
                        i % 2 === 1
                          ? <strong key={i}>{part}</strong>
                          : part
                      )}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5" suppressHydrationWarning>{fmtTime(m.time)}</p>
                  </div>

                  {/* Demo prompt buttons */}
                  {state === 'demo-prompt' && isLastBotText && (
                    <div className="flex flex-wrap gap-2 mt-2 ml-1">
                      <button onClick={playDemo}
                        className="bg-white border border-[#25d366] text-[#075e54] text-sm font-medium px-4 py-2.5 rounded-full shadow-sm hover:bg-green-50 transition-colors min-h-[2.5rem]">
                        👀 Yes, show me!
                      </button>
                      <button onClick={skipDemo}
                        className="bg-white border border-gray-300 text-gray-500 text-sm font-medium px-4 py-2.5 rounded-full shadow-sm hover:bg-gray-50 transition-colors min-h-[2.5rem]">
                        Skip
                      </button>
                    </div>
                  )}

                  {/* Location quick-reply pills */}
                  {!demoPlaying && state === 'select-location' && isLastBotText && (
                    <div className="mt-2 ml-1 space-y-2">
                      <div className="flex gap-2 items-center">
                        <input
                          type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6}
                          value={customPin}
                          onChange={e => {
                            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                            setCustomPin(v);
                            if (v.length === 6) { setInputText(''); confirmLocation(v); }
                          }}
                          placeholder="Pincode (6 digits)"
                          className="w-40 px-4 py-2.5 rounded-full border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#25d366]"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {INDIA_CITIES.map(city => (
                          <button key={city} onClick={() => confirmLocation(city)}
                            className="bg-white border border-[#25d366] text-[#075e54] text-xs font-medium px-3 py-2 rounded-full shadow-sm hover:bg-green-50 transition-colors min-h-[2rem]">
                            {city}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          if (msg.from === 'bot' && (msg as BotResult).kind === 'results') {
            const m = msg as BotResult;
            return (
              <div key={m.id} className="flex items-end gap-2 mb-2">
                <div className="w-8 h-8 rounded-full bg-[#25d366] flex items-center justify-center text-sm shrink-0">🛒</div>
                <div className="max-w-[92%]">
                  <ResultsBubble response={m.response} items={m.items} location={m.location} isDemo={m.isDemo} />
                  <p className="text-xs text-gray-500 mt-0.5 ml-1" suppressHydrationWarning>{fmtTime(m.time)}</p>
                </div>
              </div>
            );
          }

          return null;
        })}
        <div ref={bottomRef} />
      </div>

      {/* ── Input bar ── */}
      <div className="bg-[#f0f0f0] px-3 py-2 flex items-center gap-2 shrink-0 border-t border-gray-200"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onChange={e => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={inputPlaceholder}
          disabled={state === 'demo-prompt' || demoPlaying || state === 'searching' || state === 'ended'}
          className="flex-1 bg-white rounded-full px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <button
          onClick={handleSend}
          disabled={state === 'demo-prompt' || demoPlaying || !inputText.trim() || state === 'searching' || state === 'ended'}
          className="w-10 h-10 rounded-full bg-[#075e54] text-white flex items-center justify-center hover:bg-[#128c7e] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 rotate-90">
            <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
