import { strict as assert } from 'node:assert';
import test from 'node:test';
import handler from './nepal-news.js';

const SAMPLE_KP = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Government announces hydropower package</title>
    <link>https://kathmandupost.com/money/1</link>
    <pubDate>Tue, 24 Feb 2026 10:00:00 GMT</pubDate>
    <source>Kathmandu Post</source>
  </item>
  <item>
    <title>Election commission finalizes schedule</title>
    <link>https://kathmandupost.com/politics/2</link>
    <pubDate>Tue, 24 Feb 2026 09:00:00 GMT</pubDate>
    <source>Kathmandu Post</source>
  </item>
  <item>
    <title>Kathmandu startup expands digital payment platform</title>
    <link>https://kathmandupost.com/tech/3</link>
    <pubDate>Tue, 24 Feb 2026 08:00:00 GMT</pubDate>
    <source>Kathmandu Post</source>
  </item>
</channel></rss>`;

const SAMPLE_TRN = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Election commission finalizes schedule</title>
    <link>https://kathmandupost.com/politics/2</link>
    <pubDate>Tue, 24 Feb 2026 09:00:00 GMT</pubDate>
    <source>The Rising Nepal</source>
  </item>
  <item>
    <title>Security committee boosts polling readiness</title>
    <link>https://risingnepaldaily.com/news/10</link>
    <pubDate>Tue, 24 Feb 2026 11:00:00 GMT</pubDate>
    <source>The Rising Nepal</source>
  </item>
</channel></rss>`;

const EMPTY_RSS = '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>';
const SAMPLE_MIXED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>NEPSE index rises as banking and hydropower shares gain</title>
    <link>https://example.com/economy/nepse-rise</link>
    <pubDate>Tue, 24 Feb 2026 12:00:00 GMT</pubDate>
    <source>Nepal News</source>
  </item>
  <item>
    <title>Iran nears deal to buy supersonic anti-ship missiles</title>
    <link>https://example.com/world/iran-missiles</link>
    <pubDate>Tue, 24 Feb 2026 12:30:00 GMT</pubDate>
    <source>Nepal News</source>
  </item>
</channel></rss>`;

function makeRequest(query = '') {
  return new Request(`https://worldmonitor.app/api/nepal-news${query}`);
}

function makeRequestWithOrigin(query = '', origin = 'https://desktop.internal') {
  return new Request(`https://worldmonitor.app/api/nepal-news${query}`, {
    headers: { Origin: origin },
  });
}

test('aggregates and deduplicates Nepal feed items', async (t) => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('kathmandupost.com')) {
      return new Response(SAMPLE_KP, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }

    if (value.includes('risingnepaldaily.com')) {
      return new Response(SAMPLE_TRN, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }

    // Return empty-but-valid RSS for Google query sources.
    return new Response(EMPTY_RSS, {
      status: 200,
      headers: { 'Content-Type': 'application/xml' },
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=general&limit=10'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type')?.includes('application/xml'), true);

  const xml = await response.text();
  assert.match(xml, /Nepal Intelligence Feed \(general\)/);
  assert.match(xml, /Government announces hydropower package/);
  assert.match(xml, /Security committee boosts polling readiness/);

  // Duplicate item should appear once after dedupe.
  const duplicateCount = (xml.match(/Election commission finalizes schedule/g) || []).length;
  assert.equal(duplicateCount, 1);
});

test('handles unsupported topics by falling back to general', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(EMPTY_RSS, {
    status: 200,
    headers: { 'Content-Type': 'application/xml' },
  });

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=not-a-topic'));
  assert.equal(response.status, 200);
  const xml = await response.text();
  assert.match(xml, /Nepal Intelligence Feed \(general\)/);
});

test('enriches sparse topic bundles with general fallback sources', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('kathmandupost.com')) {
      return new Response(SAMPLE_KP, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response(EMPTY_RSS, { status: 200, headers: { 'Content-Type': 'application/xml' } });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=tech&limit=10'));
  assert.equal(response.status, 200);
  const xml = await response.text();

  // Topic is tech, but tech sources are sparse; fallback should still return tech-relevant stories.
  assert.match(xml, /Nepal Intelligence Feed \(tech\)/);
  assert.match(xml, /Kathmandu startup expands digital payment platform/);
  assert.ok(!/Government announces hydropower package/.test(xml));
});

test('enforces per-source cap for feed diversity', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('kathmandupost.com')) {
      return new Response(SAMPLE_KP, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    if (value.includes('risingnepaldaily.com')) {
      return new Response(SAMPLE_TRN, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }
    return new Response(EMPTY_RSS, { status: 200, headers: { 'Content-Type': 'application/xml' } });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=all&limit=10&sourceCap=1'));
  assert.equal(response.status, 200);
  const xml = await response.text();

  // With sourceCap=1, only one Kathmandu Post item should be present.
  const kpCount = (xml.match(/<source>Kathmandu Post<\/source>/g) || []).length;
  assert.equal(kpCount, 1);
});

test('filters off-topic stories for economy topic', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(SAMPLE_MIXED, {
    status: 200,
    headers: { 'Content-Type': 'application/xml' },
  });

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=economy&limit=10'));
  assert.equal(response.status, 200);

  const xml = await response.text();
  assert.match(xml, /NEPSE index rises as banking and hydropower shares gain/);
  assert.ok(!/Iran nears deal to buy supersonic anti-ship missiles/.test(xml));
});

test('respects explicit 48h window filtering', async (t) => {
  const originalFetch = globalThis.fetch;
  const now = Date.now();
  const within48h = new Date(now - 6 * 60 * 60 * 1000).toUTCString();
  const olderThan48h = new Date(now - 72 * 60 * 60 * 1000).toUTCString();
  const SAMPLE_WINDOW = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Nepal India relation sees new summit in Kathmandu</title>
    <link>https://example.com/asia/recent</link>
    <pubDate>${within48h}</pubDate>
    <source>Nepal News</source>
  </item>
  <item>
    <title>Nepal India relation sees archival policy review</title>
    <link>https://example.com/asia/old</link>
    <pubDate>${olderThan48h}</pubDate>
    <source>Nepal News</source>
  </item>
</channel></rss>`;

  globalThis.fetch = async () => new Response(SAMPLE_WINDOW, {
    status: 200,
    headers: { 'Content-Type': 'application/xml' },
  });

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest('?topic=asia&limit=10&window=48h'));
  assert.equal(response.status, 200);
  const xml = await response.text();

  assert.match(xml, /new summit in Kathmandu/);
  assert.ok(!/archival policy review/.test(xml));
});

test('allows unknown origins for public read-only Nepal feed endpoint', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(EMPTY_RSS, {
    status: 200,
    headers: { 'Content-Type': 'application/xml' },
  });

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequestWithOrigin('?topic=general&limit=10', 'https://desktop.internal'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://desktop.internal');
});
