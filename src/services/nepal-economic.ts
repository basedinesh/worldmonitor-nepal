import type { FredSeries } from '@/services/economic';

interface NrbRateEntry {
  currency?: { iso3?: string; name?: string; unit?: number };
  buy?: string;
  sell?: string;
}

interface NrbPayloadDay {
  date?: string;
  rates?: NrbRateEntry[];
}

interface NrbForexResponse {
  data?: { payload?: NrbPayloadDay[] };
}

interface NepalMarketSnapshot {
  asOf?: string | null;
  nepseIndex?: number | null;
  pointChange?: number | null;
  changePercent?: number | null;
  turnoverNpr?: number | null;
  marketCapNpr?: number | null;
  transactions?: number | null;
}

interface NepalEconomicApiResponse {
  indicators?: FredSeries[];
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const parsed = Number.parseFloat(value.replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function formatYmd(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function daysAgo(days: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

function round(value: number, precision = 2): number {
  const scale = 10 ** precision;
  return Math.round(value * scale) / scale;
}

function toFredSeries(args: {
  id: string;
  name: string;
  value: number | null;
  previous: number | null;
  date: string;
  unit: string;
  precision?: number;
}): FredSeries | null {
  if (args.value == null || !Number.isFinite(args.value)) return null;
  const precision = args.precision ?? 2;
  const previousValue = args.previous != null && Number.isFinite(args.previous)
    ? round(args.previous, precision)
    : null;
  const change = previousValue != null ? round(args.value - previousValue, precision) : null;
  const changePercent = previousValue != null && Math.abs(previousValue) > 1e-9
    ? round(((args.value - previousValue) / previousValue) * 100, 2)
    : null;

  return {
    id: args.id,
    name: args.name,
    value: round(args.value, precision),
    previousValue,
    change,
    changePercent,
    date: args.date,
    unit: args.unit,
  };
}

function pickRate(day: NrbPayloadDay | undefined, iso3: string): { buy: number | null; sell: number | null; unit: number } | null {
  const rate = day?.rates?.find((entry) => (entry.currency?.iso3 ?? '').toUpperCase() === iso3.toUpperCase());
  if (!rate) return null;
  return {
    buy: parseNumber(rate.buy),
    sell: parseNumber(rate.sell),
    unit: typeof rate.currency?.unit === 'number' && Number.isFinite(rate.currency.unit)
      ? rate.currency.unit
      : 1,
  };
}

async function fetchNrbRates(): Promise<{ latest: NrbPayloadDay | null; previous: NrbPayloadDay | null }> {
  const from = formatYmd(daysAgo(7));
  const to = formatYmd(new Date());
  const url = `https://www.nrb.org.np/api/forex/v1/rates?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&per_page=2&page=1`;
  const response = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'WorldMonitor-NepalEconomic/1.0',
    },
  });
  if (!response.ok) return { latest: null, previous: null };

  const json = await response.json() as NrbForexResponse;
  const payload = Array.isArray(json?.data?.payload) ? json.data.payload : [];
  if (payload.length === 0) return { latest: null, previous: null };

  payload.sort((a, b) => Date.parse(b.date ?? '') - Date.parse(a.date ?? ''));
  return {
    latest: payload[0] ?? null,
    previous: payload[1] ?? null,
  };
}

async function fetchNepalMarketSnapshot(): Promise<NepalMarketSnapshot | null> {
  const response = await fetch('/api/nepal-market');
  if (!response.ok) return null;
  const snapshot = await response.json() as NepalMarketSnapshot;
  return snapshot;
}

async function fetchNrbInterestIndicators(): Promise<FredSeries[]> {
  try {
    const response = await fetch('/api/nepal-economic');
    if (!response.ok) return [];
    const json = await response.json() as NepalEconomicApiResponse;
    return Array.isArray(json.indicators) ? json.indicators : [];
  } catch {
    return [];
  }
}

export async function fetchNepalEconomicIndicators(): Promise<FredSeries[]> {
  const [nrbResult, marketResult, interestResult] = await Promise.allSettled([
    fetchNrbRates(),
    fetchNepalMarketSnapshot(),
    fetchNrbInterestIndicators(),
  ]);

  const nrb = nrbResult.status === 'fulfilled' ? nrbResult.value : { latest: null, previous: null };
  const market = marketResult.status === 'fulfilled' ? marketResult.value : null;
  const interestIndicators = interestResult.status === 'fulfilled' ? interestResult.value : [];

  const indicatorDate = nrb.latest?.date ?? market?.asOf ?? formatYmd(new Date());
  const indicators: Array<FredSeries | null> = [];

  for (const indicator of interestIndicators) {
    indicators.push(indicator);
  }

  const usdLatest = pickRate(nrb.latest ?? undefined, 'USD');
  const usdPrev = pickRate(nrb.previous ?? undefined, 'USD');
  indicators.push(toFredSeries({
    id: 'USDNPR',
    name: 'USD/NPR (Sell)',
    value: usdLatest?.sell ?? null,
    previous: usdPrev?.sell ?? null,
    date: indicatorDate,
    unit: '',
    precision: 2,
  }));

  const eurLatest = pickRate(nrb.latest ?? undefined, 'EUR');
  const eurPrev = pickRate(nrb.previous ?? undefined, 'EUR');
  indicators.push(toFredSeries({
    id: 'EURNPR',
    name: 'EUR/NPR (Sell)',
    value: eurLatest?.sell ?? null,
    previous: eurPrev?.sell ?? null,
    date: indicatorDate,
    unit: '',
    precision: 2,
  }));

  const inrLatest = pickRate(nrb.latest ?? undefined, 'INR');
  const inrPrev = pickRate(nrb.previous ?? undefined, 'INR');
  indicators.push(toFredSeries({
    id: 'INR100',
    name: 'INR/NPR (100)',
    value: inrLatest?.sell ?? null,
    previous: inrPrev?.sell ?? null,
    date: indicatorDate,
    unit: '',
    precision: 2,
  }));

  const nepseIndex = typeof market?.nepseIndex === 'number' && Number.isFinite(market.nepseIndex) && market.nepseIndex > 100
    ? market.nepseIndex
    : null;
  const nepseChange = typeof market?.pointChange === 'number' && Number.isFinite(market.pointChange)
    ? market.pointChange
    : null;
  const nepsePrevious = nepseIndex != null && nepseChange != null ? nepseIndex - nepseChange : null;
  indicators.push(toFredSeries({
    id: 'NEPSE',
    name: 'NEPSE Index',
    value: nepseIndex,
    previous: nepsePrevious,
    date: market?.asOf ?? indicatorDate,
    unit: '',
    precision: 2,
  }));

  const turnoverBn = typeof market?.turnoverNpr === 'number' && Number.isFinite(market.turnoverNpr)
    ? market.turnoverNpr / 1_000_000_000
    : null;
  indicators.push(toFredSeries({
    id: 'TURNOVER',
    name: 'Turnover (NPR Bn)',
    value: turnoverBn,
    previous: null,
    date: market?.asOf ?? indicatorDate,
    unit: '',
    precision: 2,
  }));

  const marketCapTn = typeof market?.marketCapNpr === 'number' && Number.isFinite(market.marketCapNpr)
    ? market.marketCapNpr / 1_000_000_000_000
    : null;
  indicators.push(toFredSeries({
    id: 'MCAP',
    name: 'Market Cap (NPR Tn)',
    value: marketCapTn,
    previous: null,
    date: market?.asOf ?? indicatorDate,
    unit: '',
    precision: 2,
  }));

  if (typeof market?.transactions === 'number' && Number.isFinite(market.transactions)) {
    indicators.push({
      id: 'TXN',
      name: 'Transactions',
      value: round(market.transactions, 0),
      previousValue: null,
      change: null,
      changePercent: null,
      date: market?.asOf ?? indicatorDate,
      unit: '',
    });
  }

  return indicators.filter((indicator): indicator is FredSeries => indicator !== null);
}
