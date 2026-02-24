import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';

export const config = { runtime: 'edge' };

const MEROLAGANI_MARKET_SUMMARY_URL = 'https://merolagani.com/handlers/webrequesthandler.ashx?type=market_summary';
const NEPSE_NEWS_RSS_URL =
  'https://news.google.com/rss/search?q=(NEPSE+index+OR+NEPSE+points+OR+NEPSE+closes+OR+NEPSE+settles+OR+NEPSE+rises+OR+NEPSE+falls)+when:3d&hl=en-US&gl=US&ceid=US:en';
const SHARESANSAR_HOME_URL = 'https://www.sharesansar.com/';
const SHARESANSAR_INDICES_URL = 'https://www.sharesansar.com/home-indices';

const FETCH_TIMEOUT_MS = 10_000;

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const normalized = value
    .trim()
    // Normalize common grouping separators (comma, apostrophe, NBSP variants).
    .replace(/[\u00A0\u202F\s']/g, '')
    // Strip everything except digits/sign/decimal separators.
    .replace(/[^0-9+.,-]/g, '')
    // Remove thousands separators.
    .replace(/,(?=\d{3}(?:\D|$))/g, '')
    // If multiple dots are present, keep the first as decimal separator.
    .replace(/\.(?=.*\.)/g, '');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function decodeXml(str) {
  return String(str ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? decodeXml(match[1]) : '';
}

function parseRssItems(xml) {
  const items = [];
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = extractTag(block, 'title');
    if (!title) continue;
    const source = extractTag(block, 'source');
    const pubDateRaw = extractTag(block, 'pubDate');
    const pubDate = Date.parse(pubDateRaw);
    items.push({
      title,
      source: source || null,
      pubDate: Number.isFinite(pubDate) ? pubDate : Date.now(),
    });
  }
  return items;
}

function extractCookieHeader(response) {
  const headers = response?.headers;
  if (!headers) return '';

  if (typeof headers.getSetCookie === 'function') {
    const values = headers.getSetCookie();
    if (Array.isArray(values) && values.length > 0) {
      return values
        .map((cookie) => String(cookie).split(';')[0].trim())
        .filter(Boolean)
        .join('; ');
    }
  }

  const raw = headers.get('set-cookie') || '';
  if (!raw) return '';
  return raw
    .split(/,(?=[^;,=\s]+=)/g)
    .map((cookie) => cookie.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function extractCsrfToken(html) {
  const match = String(html ?? '').match(/meta\s+name=["']_token["']\s+content=["']([^"']+)["']/i);
  return match ? match[1] : '';
}

function parseShareSansarIndices(html) {
  const text = String(html ?? '');
  const rowMatch = text.match(
    /<td[^>]*>\s*NEPSE Index\s*<\/td>\s*<td[^>]*>\s*([0-9,]+(?:\.[0-9]+)?)\s*<\/td>\s*<td[^>]*>\s*([+-]?[0-9,]+(?:\.[0-9]+)?)\s*<\/td>/i,
  );
  if (!rowMatch) return null;

  const asOfMatch = text.match(/As of\s*<span[^>]*>\s*([0-9]{4}-[0-9]{2}-[0-9]{2})\s*<\/span>/i);
  const nepseIndex = parseNumber(rowMatch[1]);
  const pointChange = parseNumber(rowMatch[2]);
  if (nepseIndex == null || pointChange == null) return null;

  const previousClose = nepseIndex - pointChange;
  const changePercent = Number.isFinite(previousClose) && Math.abs(previousClose) > 0.0001
    ? (pointChange / previousClose) * 100
    : null;

  return {
    asOf: asOfMatch ? asOfMatch[1] : null,
    nepseIndex,
    pointChange,
    changePercent,
  };
}

async function fetchShareSansarSignal() {
  try {
    const homeResponse = await fetchWithTimeout(SHARESANSAR_HOME_URL, 'response');
    const homeHtml = await homeResponse.text();
    const csrfToken = extractCsrfToken(homeHtml);
    const cookieHeader = extractCookieHeader(homeResponse);
    if (!csrfToken || !cookieHeader) return null;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(SHARESANSAR_INDICES_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Accept': 'text/html,application/xhtml+xml',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'Origin': 'https://www.sharesansar.com',
          'Referer': 'https://www.sharesansar.com/',
          'Cookie': cookieHeader,
          'X-CSRF-Token': csrfToken,
          'X-Requested-With': 'XMLHttpRequest',
          'User-Agent': 'WorldMonitor-NepalMarket/1.0 (+https://worldmonitor.app)',
        },
        body: '',
      });
      if (!response.ok) return null;
      const html = await response.text();
      return parseShareSansarIndices(html);
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

function extractNepseSignalFromTitle(title) {
  const normalized = String(title ?? '');
  const compact = normalized.replace(/,/g, ' ');
  const lower = compact.toLowerCase();
  if (!lower.includes('nepse')) return null;

  let pointChange = null;
  const explicitSignedPoints = compact.match(/([+-]\d+(?:[.,]\d+)?)\s*points?/i);
  if (explicitSignedPoints) {
    pointChange = parseNumber(explicitSignedPoints[1]);
  } else {
    const directionalPoints = compact.match(
      /(?:up|down|gain(?:ed|s)?|lose(?:s|t)?|lost|fall(?:s|en)?|drop(?:s|ped)?|decline(?:s|d)?|slip(?:s|ped)?|shed|add(?:ed|s)?|jump(?:s|ed)?|surge(?:d|s)?|soar(?:ed|s)?|inches?\s+up)\s+(\d+(?:[.,]\d+)?)\s*points?/i,
    );
    if (directionalPoints) {
      const magnitude = parseNumber(directionalPoints[1]);
      if (magnitude != null) {
        const isNegative = /down|lose|lost|fall|drop|decline|slip|shed/i.test(directionalPoints[0]);
        pointChange = isNegative ? -Math.abs(magnitude) : Math.abs(magnitude);
      }
    }
  }

  const indexMatch =
    compact.match(/\b(?:settle(?:s|d)?(?:\s+at)?|close(?:s|d)?(?:\s+at)?|at)\s*([0-9][0-9,\u00A0\u202F\s']*(?:\.\d+)?)/i) ||
    compact.match(/\b(?:index|nepse)\s*(?:at|to)\s*([0-9][0-9,\u00A0\u202F\s']*(?:\.\d+)?)/i);
  const nepseIndex = indexMatch ? parseNumber(indexMatch[1]) : null;

  let changePercent = null;
  if (pointChange != null && nepseIndex != null) {
    const previousClose = nepseIndex - pointChange;
    if (Number.isFinite(previousClose) && Math.abs(previousClose) > 0.0001) {
      changePercent = (pointChange / previousClose) * 100;
    }
  }

  if (pointChange == null && nepseIndex == null) return null;
  return { pointChange, nepseIndex, changePercent };
}

function pickBestNepseSignal(items) {
  let best = null;
  for (const item of items) {
    const signal = extractNepseSignalFromTitle(item.title);
    if (!signal) continue;
    const score =
      (signal.nepseIndex != null ? 2 : 0) +
      (signal.pointChange != null ? 2 : 0) +
      (Date.now() - item.pubDate < 24 * 60 * 60 * 1000 ? 1 : 0);

    if (!best || score > best.score || (score === best.score && item.pubDate > best.pubDate)) {
      best = { ...signal, score, pubDate: item.pubDate, title: item.title, source: item.source };
    }
  }
  if (!best) return null;
  return {
    nepseIndex: best.nepseIndex,
    pointChange: best.pointChange,
    changePercent: best.changePercent,
    title: best.title,
    source: best.source,
  };
}

async function fetchWithTimeout(url, responseType = 'json') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': responseType === 'json' ? 'application/json' : 'application/rss+xml, application/xml, text/xml',
        'User-Agent': 'WorldMonitor-NepalMarket/1.0 (+https://worldmonitor.app)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (responseType === 'json') return response.json();
    if (responseType === 'text') return response.text();
    return response;
  } finally {
    clearTimeout(timeout);
  }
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
    const [marketSummaryResult, nepseNewsResult, shareSansarResult] = await Promise.allSettled([
      fetchWithTimeout(MEROLAGANI_MARKET_SUMMARY_URL, 'json'),
      fetchWithTimeout(NEPSE_NEWS_RSS_URL, 'text'),
      fetchShareSansarSignal(),
    ]);

    const marketSummary = marketSummaryResult.status === 'fulfilled' ? marketSummaryResult.value : null;
    const nepseNewsXml = nepseNewsResult.status === 'fulfilled' ? nepseNewsResult.value : '';
    const nepseSignal = pickBestNepseSignal(parseRssItems(nepseNewsXml));
    const shareSansarSignal = shareSansarResult.status === 'fulfilled' ? shareSansarResult.value : null;

    const overall = marketSummary?.overall ?? {};
    const turnoverRows = Array.isArray(marketSummary?.turnover?.detail)
      ? marketSummary.turnover.detail
      : [];
    const topTurnover = turnoverRows
      .slice(0, 5)
      .map((row) => ({
        symbol: row.s || '',
        turnoverNpr: parseNumber(row.t),
        lastPrice: parseNumber(row.lp),
        changePercent: parseNumber(row.pc),
        quantity: parseNumber(row.q),
      }))
      .filter((row) => row.symbol);

    const payload = {
      asOf: shareSansarSignal?.asOf || overall.d || new Date().toISOString(),
      nepseIndex: shareSansarSignal?.nepseIndex ?? nepseSignal?.nepseIndex ?? null,
      pointChange: shareSansarSignal?.pointChange ?? nepseSignal?.pointChange ?? null,
      changePercent: shareSansarSignal?.changePercent ?? nepseSignal?.changePercent ?? null,
      turnoverNpr: parseNumber(overall.t),
      tradedShares: parseNumber(overall.q),
      transactions: parseNumber(overall.tn),
      tradedScrips: parseNumber(overall.st),
      marketCapNpr: parseNumber(overall.mc),
      freeFloatCapNpr: parseNumber(overall.fc),
      headline: nepseSignal?.title ?? null,
      headlineSource: nepseSignal?.source ?? null,
      topTurnover,
      source: shareSansarSignal ? 'sharesansar+merolagani+google-news' : 'merolagani+google-news',
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=180, s-maxage=180, stale-while-revalidate=300',
        ...cors,
      },
    });
  } catch (error) {
    console.error('[api/nepal-market] failed:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch Nepal market snapshot' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
}
