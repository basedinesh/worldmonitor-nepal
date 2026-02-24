import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';

export const config = { runtime: 'edge' };

const FR24_URL =
  'https://data-live.flightradar24.com/zones/fcgi/feed.js?bounds=90,-90,-180,180&faa=1&satellite=1&mlat=1&flarm=1&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=900&gliders=0&stats=1';
const ADSB_MIL_URL = 'https://api.adsb.lol/v2/mil';
const FETCH_TIMEOUT_MS = 8_000;

const MILITARY_CALLSIGN_RE = /^(RCH|REACH|DUKE|KING|GOLD|NAVY|ARMY|MARINE|NATO|RAF|GAF|FAF|IAF|THK|TUR|RSAF|UAF|JPN|JASDF|ROKAF|KAF|RAAF|CANFORCE|CFC|AME|PLF|HAF|EGY|PAF|FORTE|HAWK|REAPER|COBRA|RIVET|OLIVE|SNTRY|DRAGN|BONE|DEATH|DOOM|TRIDENT|ASCOT|CNV|HMX|DUSTOFF|EVAC|MOOSE|HERKY)/i;

function toFiniteNumber(value) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'WorldMonitor-MilitaryFallback/1.0 (+https://worldmonitor.app)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function parseFr24Flights(payload) {
  const flights = [];
  if (!payload || typeof payload !== 'object') return flights;

  for (const [key, value] of Object.entries(payload)) {
    if (!Array.isArray(value)) continue;
    if (!/^[a-f0-9]+$/i.test(key)) continue;

    const hex = String(value[0] ?? '').trim().toLowerCase();
    const lat = toFiniteNumber(value[1]);
    const lon = toFiniteNumber(value[2]);
    const heading = toFiniteNumber(value[3]);
    const altitudeFt = toFiniteNumber(value[4]);
    const speedKt = toFiniteNumber(value[5]);
    const callsign = String(value[13] ?? '').trim();
    const typeCode = String(value[8] ?? value[9] ?? '').trim();
    const registration = String(value[10] ?? value[11] ?? '').trim();

    if (!hex || lat == null || lon == null) continue;
    if (!callsign || !MILITARY_CALLSIGN_RE.test(callsign)) continue;

    flights.push({
      provider: 'fr24',
      hex,
      callsign,
      lat,
      lon,
      heading,
      altitudeFt,
      speedKt,
      typeCode: typeCode || null,
      registration: registration || null,
      lastSeen: Date.now(),
    });
  }

  return flights;
}

function parseAdsbFlights(payload) {
  const flights = [];
  const aircraft = Array.isArray(payload?.ac) ? payload.ac : [];
  const now = Date.now();

  for (const item of aircraft) {
    const hex = String(item?.hex ?? '').trim().toLowerCase();
    const lat = toFiniteNumber(item?.lat);
    const lon = toFiniteNumber(item?.lon);
    if (!hex || lat == null || lon == null) continue;

    const callsign = String(item?.flight ?? '').trim();
    const seenSeconds = toFiniteNumber(item?.seen_pos ?? item?.seen) ?? 0;
    const lastSeen = now - Math.max(0, seenSeconds) * 1000;

    flights.push({
      provider: 'adsb',
      hex,
      callsign: callsign || null,
      lat,
      lon,
      heading: toFiniteNumber(item?.track),
      altitudeFt: toFiniteNumber(item?.alt_baro),
      speedKt: toFiniteNumber(item?.gs),
      typeCode: item?.t ? String(item.t) : null,
      registration: item?.r ? String(item.r) : null,
      lastSeen,
    });
  }

  return flights;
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
    let provider = 'none';
    let flights = [];

    try {
      const fr24 = await fetchJsonWithTimeout(FR24_URL);
      const parsed = parseFr24Flights(fr24);
      if (parsed.length > 0) {
        provider = 'fr24';
        flights = parsed;
      }
    } catch (error) {
      console.warn('[api/fr24-military] FR24 fallback failed:', error);
    }

    if (flights.length === 0) {
      const adsb = await fetchJsonWithTimeout(ADSB_MIL_URL);
      const parsed = parseAdsbFlights(adsb);
      if (parsed.length > 0) {
        provider = 'adsb';
        flights = parsed;
      }
    }

    return new Response(JSON.stringify({
      provider,
      count: flights.length,
      flights: flights.slice(0, 300),
      fetchedAt: new Date().toISOString(),
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=240',
        ...cors,
      },
    });
  } catch (error) {
    console.error('[api/fr24-military] failed:', error);
    return new Response(JSON.stringify({ error: 'Military fallback unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
}
