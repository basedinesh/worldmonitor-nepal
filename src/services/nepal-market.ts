import type { MarketData } from '@/types';

interface NepalMarketSnapshot {
  nepseIndex?: number | null;
  pointChange?: number | null;
  changePercent?: number | null;
  turnoverNpr?: number | null;
  marketCapNpr?: number | null;
}

export async function fetchNepalMarketQuote(): Promise<MarketData | null> {
  try {
    const response = await fetch('/api/nepal-market');
    if (!response.ok) return null;

    const snapshot: NepalMarketSnapshot = await response.json();
    const index = typeof snapshot.nepseIndex === 'number' &&
      Number.isFinite(snapshot.nepseIndex) &&
      snapshot.nepseIndex > 100
      ? snapshot.nepseIndex
      : null;
    const turnoverBillion = typeof snapshot.turnoverNpr === 'number' && Number.isFinite(snapshot.turnoverNpr)
      ? snapshot.turnoverNpr / 1_000_000_000
      : null;
    const marketCapBillion = typeof snapshot.marketCapNpr === 'number' && Number.isFinite(snapshot.marketCapNpr)
      ? snapshot.marketCapNpr / 1_000_000_000
      : null;

    const fallbackPrice = index ?? turnoverBillion ?? marketCapBillion;
    if (fallbackPrice == null) return null;

    const pointChange = typeof snapshot.pointChange === 'number' && Number.isFinite(snapshot.pointChange)
      ? snapshot.pointChange
      : null;
    const rawChange = (() => {
      if (typeof snapshot.changePercent === 'number' && Number.isFinite(snapshot.changePercent)) {
        return snapshot.changePercent;
      }
      if (index != null && pointChange != null) {
        const previous = index - pointChange;
        if (Number.isFinite(previous) && Math.abs(previous) > 1e-9) {
          return (pointChange / previous) * 100;
        }
      }
      return 0;
    })();
    const change = Math.abs(rawChange) > 25 ? 0 : rawChange;

    return {
      symbol: 'NEPSE',
      name: index != null ? 'NEPSE Index' : 'NEPSE Turnover (Bn NPR)',
      display: index != null ? 'NEPSE' : 'NEPSE T/O',
      price: fallbackPrice,
      change,
    };
  } catch {
    return null;
  }
}
