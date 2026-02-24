import XLSX from 'xlsx';
import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';

export const config = { runtime: 'nodejs' };

const NRB_POSTS_URL = 'https://www.nrb.org.np/api/app/v1/posts';
const FETCH_TIMEOUT_MS = 15_000;

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/,/g, '').trim();
  if (!normalized) return null;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value, precision = 2) {
  const scale = 10 ** precision;
  return Math.round(value * scale) / scale;
}

function summarize(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (sorted.length === 0) return null;

  const sum = sorted.reduce((acc, value) => acc + value, 0);
  const midpoint = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0
    ? (sorted[midpoint - 1] + sorted[midpoint]) / 2
    : sorted[midpoint];

  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: sum / sorted.length,
    median,
  };
}

function pushRates(target, row) {
  if (!Array.isArray(row)) return;
  for (let idx = 1; idx < row.length; idx += 1) {
    const parsed = parseNumber(row[idx]);
    if (parsed == null) continue;
    if (parsed <= 0 || parsed > 40) continue;
    target.push(parsed);
  }
}

function parseInterestWorkbook(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const primarySheet = workbook.SheetNames[0];
  const sheet = workbook.Sheets[primarySheet];
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: false,
  });

  const loanRates = [];
  const depositRates = [];

  let section = null;
  for (const row of rows) {
    const label = String(row?.[0] ?? '').trim().toLowerCase();
    if (!label) continue;

    if (label === 'sectorwise loan') {
      section = 'loan';
      continue;
    }
    if (label === 'deposits') {
      section = 'deposit';
      continue;
    }

    if (section === 'loan') {
      if (!/^\d+\./.test(label)) continue;
      pushRates(loanRates, row);
      continue;
    }

    if (section === 'deposit') {
      if (!/saving|fixed|deposit|recurring|others|non interest/.test(label)) continue;
      if (/non interest/.test(label)) continue;
      pushRates(depositRates, row);
    }
  }

  const loanSummary = summarize(loanRates);
  const depositSummary = summarize(depositRates);
  const spread = loanSummary && depositSummary
    ? loanSummary.mean - depositSummary.mean
    : null;

  return {
    loanSummary,
    depositSummary,
    spread,
  };
}

async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Accept': 'application/json, application/octet-stream, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'User-Agent': 'WorldMonitor-NepalEconomic/1.0 (+https://worldmonitor.app)',
        ...(init.headers || {}),
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchInterestRatePosts(limit = 2) {
  const url = `${NRB_POSTS_URL}?post_type=MFD&q=${encodeURIComponent('Interest rate structure as of')}&per_page=${limit}&page=1`;
  const response = await fetchWithTimeout(url);
  const json = await response.json();
  const payload = Array.isArray(json?.data?.payload) ? json.data.payload : [];

  return payload
    .filter((post) =>
      typeof post?.slug === 'string' &&
      post.slug.toLowerCase().endsWith('.xlsx') &&
      /interest rate structure/i.test(String(post.post_title ?? '')))
    .slice(0, limit);
}

async function fetchInterestSummary(post) {
  if (!post?.slug) return null;
  const response = await fetchWithTimeout(post.slug);
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const summary = parseInterestWorkbook(buffer);
  if (!summary.loanSummary && !summary.depositSummary) return null;
  return {
    ...summary,
    asOf: post.post_date ?? null,
    title: post.post_title ?? null,
    sourceFile: post.slug,
  };
}

function toIndicator({ id, name, value, previousValue, asOf, unit = '%' }) {
  if (value == null || !Number.isFinite(value)) return null;
  const prev = previousValue != null && Number.isFinite(previousValue)
    ? round(previousValue, 2)
    : null;
  const change = prev != null ? round(value - prev, 2) : null;
  const changePercent = prev != null && Math.abs(prev) > 1e-9
    ? round(((value - prev) / prev) * 100, 2)
    : null;

  return {
    id,
    name,
    value: round(value, 2),
    previousValue: prev,
    change,
    changePercent,
    date: asOf || new Date().toISOString().slice(0, 10),
    unit,
  };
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
    const posts = await fetchInterestRatePosts(2);
    const [latest, previous] = await Promise.all([
      posts[0] ? fetchInterestSummary(posts[0]) : Promise.resolve(null),
      posts[1] ? fetchInterestSummary(posts[1]) : Promise.resolve(null),
    ]);

    const indicators = [
      toIndicator({
        id: 'NRB_LOAN_AVG',
        name: 'Avg Lending Rate (MFI)',
        value: latest?.loanSummary?.mean ?? null,
        previousValue: previous?.loanSummary?.mean ?? null,
        asOf: latest?.asOf,
      }),
      toIndicator({
        id: 'NRB_DEP_AVG',
        name: 'Avg Deposit Rate (MFI)',
        value: latest?.depositSummary?.mean ?? null,
        previousValue: previous?.depositSummary?.mean ?? null,
        asOf: latest?.asOf,
      }),
      toIndicator({
        id: 'NRB_SPREAD',
        name: 'Lending-Deposit Spread',
        value: latest?.spread ?? null,
        previousValue: previous?.spread ?? null,
        asOf: latest?.asOf,
      }),
      toIndicator({
        id: 'NRB_LOAN_MED',
        name: 'Median Lending Rate (MFI)',
        value: latest?.loanSummary?.median ?? null,
        previousValue: previous?.loanSummary?.median ?? null,
        asOf: latest?.asOf,
      }),
      toIndicator({
        id: 'NRB_DEP_MED',
        name: 'Median Deposit Rate (MFI)',
        value: latest?.depositSummary?.median ?? null,
        previousValue: previous?.depositSummary?.median ?? null,
        asOf: latest?.asOf,
      }),
    ].filter(Boolean);

    return new Response(JSON.stringify({
      asOf: latest?.asOf ?? null,
      source: 'NRB MFD Interest Structure',
      indicators,
      metadata: {
        latestTitle: latest?.title ?? null,
        latestSourceFile: latest?.sourceFile ?? null,
        loanSamples: latest?.loanSummary?.count ?? 0,
        depositSamples: latest?.depositSummary?.count ?? 0,
      },
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=7200, s-maxage=7200, stale-while-revalidate=7200',
        ...cors,
      },
    });
  } catch (error) {
    console.error('[api/nepal-economic] failed:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch Nepal economic indicators', indicators: [] }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }
}
