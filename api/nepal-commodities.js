import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';

export const config = { runtime: 'edge' };

const METAL_PRICE_URL = 'https://gold-silver.sabinmagar.com.np/wp-json/v1/metal-prices/';
const FETCH_TIMEOUT_MS = 10_000;

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const parsed = Number.parseFloat(value.replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'WorldMonitor-NepalCommodities/1.0 (+https://worldmonitor.app)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function flattenMetals(payload) {
  if (!Array.isArray(payload)) return [];
  return payload
    .flatMap((entry) => Array.isArray(entry) ? entry : [entry])
    .filter((entry) => entry && typeof entry === 'object');
}

function pickLatestMetal(entries, matcher) {
  const candidates = entries
    .filter((entry) => matcher(String(entry?.metal?.name ?? '')))
    .map((entry) => ({
      name: String(entry?.metal?.name ?? ''),
      date: String(entry?.date ?? ''),
      perTola: parseNumber(entry?.price_per_tola),
      perTenGram: parseNumber(entry?.price_per_ten_gram),
    }))
    .filter((entry) => (entry.perTola ?? 0) > 0 || (entry.perTenGram ?? 0) > 0);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return candidates[0];
}

export default async function handler(req) {
  if (isDisallowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const cors = getCorsHeaders(req, 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  try {
    const json = await fetchWithTimeout(METAL_PRICE_URL);
    const entries = flattenMetals(json?.data);

    const gold = pickLatestMetal(entries, (name) => /gold/i.test(name));
    const silver = pickLatestMetal(entries, (name) => /silver/i.test(name));

    const commodities = [];
    if (gold) {
      commodities.push({
        symbol: 'NPGOLD',
        name: gold.name || 'Gold',
        display: 'GOLD (NPR/Tola)',
        price: gold.perTola ?? null,
        pricePerTenGram: gold.perTenGram ?? null,
        unit: 'NPR',
      });
    }

    if (silver) {
      commodities.push({
        symbol: 'NPSILVER',
        name: silver.name || 'Silver',
        display: 'SILVER (NPR/Tola)',
        price: silver.perTola ?? null,
        pricePerTenGram: silver.perTenGram ?? null,
        unit: 'NPR',
      });
    }

    return new Response(JSON.stringify({
      asOf: gold?.date ?? silver?.date ?? null,
      source: 'gold-silver.sabinmagar.com.np',
      commodities,
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
        ...cors,
      },
    });
  } catch (error) {
    console.error('[api/nepal-commodities] failed:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch Nepal commodity prices', commodities: [] }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
}

