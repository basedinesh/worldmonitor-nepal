interface NepalCommodityApiItem {
  symbol?: string;
  name?: string;
  display?: string;
  price?: number | null;
}

interface NepalCommodityResponse {
  commodities?: NepalCommodityApiItem[];
}

export interface NepalCommodityQuote {
  display: string;
  price: number | null;
  change: number | null;
}

export async function fetchNepalCommodities(): Promise<NepalCommodityQuote[]> {
  try {
    const response = await fetch('/api/nepal-commodities');
    if (!response.ok) return [];
    const json = await response.json() as NepalCommodityResponse;
    const commodities = Array.isArray(json.commodities) ? json.commodities : [];

    return commodities
      .map((item) => ({
        display: item.display ?? item.name ?? item.symbol ?? 'Commodity',
        price: typeof item.price === 'number' && Number.isFinite(item.price) ? item.price : null,
        change: null,
      }))
      .filter((item) => item.price !== null);
  } catch {
    return [];
  }
}

