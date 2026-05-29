import { Country, Currency, NormalizedProduct } from './types';

export interface Platform {
  id: string;
  name: string;
  emoji: string;
  color: string;
  bgColor: string;
  country: Country;
  actor: string;
  deliveryTime: string;
  deliveryFee: number;
  /** location = city name for India, ZIP code for US */
  buildInput: (query: string, location: string) => Record<string, unknown>;
  normalize: (item: unknown) => NormalizedProduct;
}

// India cities supported by Swiggy Instamart (other platforms accept any location string)
export const INDIA_CITIES = [
  'Bangalore',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Pune',
  'Ahmedabad',
] as const;

export type IndiaCity = (typeof INDIA_CITIES)[number];

// Maps 3-digit pincode prefix → Swiggy city name
const PINCODE_PREFIX_TO_CITY: Record<string, IndiaCity> = {
  '110': 'Delhi', '111': 'Delhi', '112': 'Delhi', '113': 'Delhi',
  '114': 'Delhi', '115': 'Delhi', '116': 'Delhi', '117': 'Delhi',
  '118': 'Delhi', '119': 'Delhi', '120': 'Delhi', '121': 'Delhi',
  '122': 'Delhi', '123': 'Delhi', '124': 'Delhi', '125': 'Delhi',
  '126': 'Delhi', '127': 'Delhi', '128': 'Delhi', '129': 'Delhi',
  '130': 'Delhi', '131': 'Delhi', '132': 'Delhi', '133': 'Delhi',
  '400': 'Mumbai', '401': 'Mumbai', '402': 'Mumbai', '403': 'Mumbai',
  '410': 'Mumbai', '421': 'Mumbai',
  '380': 'Ahmedabad', '382': 'Ahmedabad', '383': 'Ahmedabad', '384': 'Ahmedabad',
  '411': 'Pune', '412': 'Pune', '413': 'Pune', '414': 'Pune',
  '500': 'Hyderabad', '501': 'Hyderabad', '502': 'Hyderabad', '503': 'Hyderabad',
  '504': 'Hyderabad', '505': 'Hyderabad',
  '560': 'Bangalore', '561': 'Bangalore', '562': 'Bangalore', '563': 'Bangalore',
  '564': 'Bangalore', '565': 'Bangalore', '566': 'Bangalore',
  '600': 'Chennai', '601': 'Chennai', '602': 'Chennai', '603': 'Chennai',
  '604': 'Chennai', '605': 'Chennai',
  '700': 'Kolkata', '701': 'Kolkata', '702': 'Kolkata', '703': 'Kolkata',
  '704': 'Kolkata', '711': 'Kolkata',
};

/** Resolves a 6-digit pincode or city name to a Swiggy-compatible city name. */
export function resolveSwiggyCity(location: string): IndiaCity {
  if (/^\d{6}$/.test(location)) {
    return PINCODE_PREFIX_TO_CITY[location.slice(0, 3)] ?? 'Bangalore';
  }
  // Already a city name — normalise casing against known list
  const match = INDIA_CITIES.find(
    (c) => c.toLowerCase() === location.toLowerCase()
  );
  return match ?? 'Bangalore';
}

// ── Generic field extractors ──────────────────────────────────────────────────

function extractPrice(item: Record<string, unknown>): number | null {
  const fields = [
    'price', 'sellingPrice', 'selling_price', 'currentPrice', 'finalPrice',
    'offerPrice', 'salePrice', 'discountedPrice', 'amount', 'cost',
    'discounted_price', 'offer_price', 'sp', 'discountPrice',
  ];
  for (const f of fields) {
    const val = item[f];
    if (val !== undefined && val !== null) {
      const num = parseFloat(String(val).replace(/[^\d.]/g, ''));
      if (!isNaN(num) && num > 0) return num;
    }
  }
  return null;
}

function extractMrp(item: Record<string, unknown>): number | null {
  const fields = [
    'mrp', 'MRP', 'originalPrice', 'listPrice', 'regularPrice',
    'compareAtPrice', 'compare_at_price', 'maxRetailPrice', 'strikePrice',
  ];
  for (const f of fields) {
    const val = item[f];
    if (val !== undefined && val !== null) {
      const num = parseFloat(String(val).replace(/[^\d.]/g, ''));
      if (!isNaN(num) && num > 0) return num;
    }
  }
  return null;
}

function extractName(item: Record<string, unknown>): string {
  return String(
    item.name ?? item.title ?? item.productName ?? item.product_name ??
    item.itemName ?? item.item_name ?? item.displayName ?? 'Unknown product'
  );
}

function extractInStock(item: Record<string, unknown>): boolean {
  const fields = ['inStock', 'in_stock', 'available', 'availability', 'stockStatus', 'stock_status', 'isAvailable'];
  for (const f of fields) {
    const val = item[f];
    if (val !== undefined) {
      if (typeof val === 'boolean') return val;
      const s = String(val).toLowerCase();
      if (['false', '0', 'out of stock', 'unavailable', 'outofstock', 'out_of_stock'].includes(s)) return false;
      if (['true', '1', 'in stock', 'available', 'instock', 'in_stock'].includes(s)) return true;
    }
  }
  return true; // default assume in stock
}

function extractImage(item: Record<string, unknown>): string {
  return String(
    item.imageUrl ?? item.image ?? item.thumbnail ?? item.img ??
    item.pictureUrl ?? item.photo ?? item.imageURL ?? ''
  );
}

function extractUnit(item: Record<string, unknown>): string {
  return String(
    item.packSize ?? item.pack_size ?? item.unit ?? item.size ??
    item.weight ?? item.quantity ?? item.variant ?? ''
  );
}

function makeNormalizer(currency: Currency) {
  return (raw: unknown): NormalizedProduct => {
    const item = (raw ?? {}) as Record<string, unknown>;
    return {
      name: extractName(item),
      price: extractPrice(item),
      mrp: extractMrp(item),
      currency,
      unit: extractUnit(item),
      inStock: extractInStock(item),
      imageUrl: extractImage(item),
    };
  };
}

// ── Platform-specific normalizers ─────────────────────────────────────────────

// Blinkit fields: name, price, mrp, out_of_stock, variant, images (array), eta_in_minutes
function normalizeBlinkit(raw: unknown): NormalizedProduct {
  const item = (raw ?? {}) as Record<string, unknown>;
  const imgs = item.images;
  return {
    name: String(item.name ?? 'Unknown'),
    price: item.price != null ? parseFloat(String(item.price)) || null : null,
    mrp: item.mrp != null ? parseFloat(String(item.mrp)) || null : null,
    currency: 'INR',
    unit: String(item.variant ?? ''),
    inStock: item.out_of_stock !== true && item.out_of_stock !== 'true' && item.out_of_stock !== 1,
    imageUrl: Array.isArray(imgs) ? String(imgs[0] ?? '') : String(imgs ?? ''),
  };
}

// Zepto fields: name, discounted_selling_price, selling_price, mrp,
//               out_of_stock, formatted_packsize, image_url
function normalizeZepto(raw: unknown): NormalizedProduct {
  const item = (raw ?? {}) as Record<string, unknown>;
  const price = item.discounted_selling_price ?? item.selling_price;
  return {
    name: String(item.name ?? 'Unknown'),
    price: price != null ? parseFloat(String(price)) || null : null,
    mrp: item.mrp != null ? parseFloat(String(item.mrp)) || null : null,
    currency: 'INR',
    unit: String(item.formatted_packsize ?? item.packsize ?? ''),
    inStock: item.out_of_stock !== true && item.out_of_stock !== 'true' && item.out_of_stock !== 1,
    imageUrl: String(item.image_url ?? ''),
  };
}

// ── Platform definitions ──────────────────────────────────────────────────────

export const PLATFORMS: Platform[] = [
  // ─── India ────────────────────────────────────────────────────────────────
  {
    id: 'blinkit',
    name: 'Blinkit',
    emoji: '🟡',
    color: '#1E1E1E',
    bgColor: '#FFF9C4',
    country: 'india',
    actor: 'krazee_kaushik/blinkit-product-results-scraper',
    deliveryTime: '10–20 min',
    deliveryFee: 0,
    buildInput: (query, location) => ({
      searchQueries: [query],
      locations: [location],
      maxItems: 5,
    }),
    normalize: normalizeBlinkit,
  },
  {
    id: 'zepto',
    name: 'Zepto',
    emoji: '🟣',
    color: '#ffffff',
    bgColor: '#EDE7F6',
    country: 'india',
    // Location not supported by this actor — searches nationally
    actor: 'shahidirfan/zepto-product-scraper',
    deliveryTime: '10–15 min',
    deliveryFee: 0,
    buildInput: (query, _location) => ({
      query,
    }),
    normalize: normalizeZepto,
  },
];

export function getPlatforms(country: Country): Platform[] {
  return PLATFORMS.filter((p) => p.country === country);
}
