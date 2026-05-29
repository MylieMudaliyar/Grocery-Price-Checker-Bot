import { getPlatforms, Platform } from './platforms';
import { Country, PlatformResult, CartTotal, SearchResponse } from './types';

const APIFY_BASE = 'https://api.apify.com/v2';

export async function runActor(
  platform: Platform,
  query: string,
  location: string,
): Promise<PlatformResult> {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new Error('APIFY_TOKEN not configured');

  const actorPath = platform.actor.replace('/', '~');
  const url =
    `${APIFY_BASE}/acts/${actorPath}/run-sync-get-dataset-items` +
    `?token=${token}&timeout=60&memory=256`;

  let rawProducts: unknown[] = [];

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(platform.buildInput(query, location)),
      signal: AbortSignal.timeout(65_000),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
    }

    rawProducts = await res.json();
    if (!Array.isArray(rawProducts)) rawProducts = [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      platformId: platform.id,
      platformName: platform.name,
      emoji: platform.emoji,
      color: platform.color,
      item: query,
      products: [],
      cheapestPrice: null,
      error: friendlyError(msg),
      deliveryTime: platform.deliveryTime,
      deliveryFee: platform.deliveryFee,
    };
  }

  const allProducts = rawProducts.slice(0, 8).map(platform.normalize);

  // Keep only products whose name is relevant to the search query.
  // Split query into meaningful words (>2 chars) and require at least one to
  // appear in the product name (handles singular/plural by stripping trailing s).
  const queryWords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => w.replace(/s$/, '')); // simple singular

  const products = allProducts.filter((p) => {
    const name = p.name.toLowerCase().replace(/s\b/g, ''); // strip trailing s
    return queryWords.length === 0 || queryWords.some((w) => name.includes(w));
  });

  const prices = products
    .filter((p) => p.inStock && p.price !== null)
    .map((p) => p.price!);
  const cheapestPrice = prices.length > 0 ? Math.min(...prices) : null;

  return {
    platformId: platform.id,
    platformName: platform.name,
    emoji: platform.emoji,
    color: platform.color,
    item: query,
    products,
    cheapestPrice,
    error: null,
    deliveryTime: platform.deliveryTime,
    deliveryFee: platform.deliveryFee,
  };
}

export async function searchPrices(
  country: Country,
  items: string[],
  location: string,
): Promise<SearchResponse> {
  const platforms = getPlatforms(country);

  const tasks = items.flatMap((item) =>
    platforms.map((p) => runActor(p, item.trim(), location)),
  );
  const results = await Promise.all(tasks);

  const cartTotals: CartTotal[] = platforms.map((platform) => {
    const platformResults = results.filter((r) => r.platformId === platform.id);
    const found = platformResults.filter((r) => r.cheapestPrice !== null);
    const subtotal = found.reduce((sum, r) => sum + r.cheapestPrice!, 0);
    return {
      platformId: platform.id,
      platformName: platform.name,
      emoji: platform.emoji,
      total: subtotal + (found.length > 0 ? platform.deliveryFee : 0),
      itemsFound: found.length,
    };
  });

  cartTotals.sort((a, b) => {
    if (a.itemsFound === 0) return 1;
    if (b.itemsFound === 0) return -1;
    return a.total - b.total;
  });

  return { results, cartTotals, fetchedAt: new Date().toISOString() };
}

export function friendlyError(raw: string): string {
  if (raw.includes('408') || raw.includes('timeout') || raw.includes('abort'))
    return 'Request timed out — platform may be slow right now.';
  if (raw.includes('402')) return 'Apify credit limit reached.';
  if (raw.includes('401') || raw.includes('403'))
    return 'Authentication failed — check your Apify token.';
  if (raw.includes('429')) return 'Rate limit hit — try again in a moment.';
  return 'Data unavailable for this platform.';
}
