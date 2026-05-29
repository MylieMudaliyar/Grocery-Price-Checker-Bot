import { NextRequest, NextResponse } from 'next/server';
import { Country } from '@/lib/types';
import { searchPrices } from '@/lib/search';

export const maxDuration = 120;

export async function POST(request: NextRequest) {
  let body: { country?: Country; items?: string[]; location?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { country, items, location } = body;
  if (!country || !items || items.length === 0) {
    return NextResponse.json({ error: 'country and items are required' }, { status: 400 });
  }

  const resolvedLocation = location?.trim() || (country === 'india' ? 'Bangalore' : '10001');

  try {
    const response = await searchPrices(country, items, resolvedLocation);
    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Search failed' },
      { status: 500 },
    );
  }
}
