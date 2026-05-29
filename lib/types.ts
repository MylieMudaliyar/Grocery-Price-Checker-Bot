export type Country = 'india';
export type Currency = 'INR';

export interface NormalizedProduct {
  name: string;
  price: number | null;
  mrp: number | null;
  currency: Currency;
  unit: string;
  inStock: boolean;
  imageUrl: string;
}

export interface PlatformResult {
  platformId: string;
  platformName: string;
  emoji: string;
  color: string;
  item: string;
  products: NormalizedProduct[];
  cheapestPrice: number | null;
  error: string | null;
  deliveryTime: string;
  deliveryFee: number;
}

export interface CartTotal {
  platformId: string;
  platformName: string;
  emoji: string;
  total: number;
  itemsFound: number;
}

export interface SearchResponse {
  results: PlatformResult[];
  cartTotals: CartTotal[];
  fetchedAt: string;
}
