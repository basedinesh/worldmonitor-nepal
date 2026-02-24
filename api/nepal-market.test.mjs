import { strict as assert } from 'node:assert';
import test from 'node:test';
import handler from './nepal-market.js';

const MARKET_SUMMARY_PAYLOAD = {
  overall: {
    d: '2026/02/24 03:00:00',
    t: '4232407613.5600',
    q: '9364938',
    tn: '49093',
    st: '328',
    mc: '4438588345623.5',
    fc: '1510317400802.3',
  },
  turnover: {
    detail: [
      { s: 'ABC', t: 123456789.1, lp: 100.5, pc: 1.2, q: 1000 },
    ],
  },
};

function makeRequest() {
  return new Request('https://worldmonitor.app/api/nepal-market', { method: 'GET' });
}

test('parses NEPSE closing index from headline with grouped number', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('merolagani.com')) {
      return new Response(JSON.stringify(MARKET_SUMMARY_PAYLOAD), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (value.includes('sharesansar.com')) {
      return new Response('blocked', { status: 503 });
    }
    if (value.includes('news.google.com')) {
      const rss = `<?xml version="1.0"?>
        <rss version="2.0"><channel>
          <item>
            <title>All stock market indices fall; NEPSE closes at 2,614 points</title>
            <pubDate>Tue, 24 Feb 2026 10:00:00 GMT</pubDate>
            <source>Khabarhub</source>
          </item>
        </channel></rss>`;
      return new Response(rss, {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${value}`);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest());
  assert.equal(response.status, 200);
  const json = await response.json();

  assert.equal(json.nepseIndex, 2614);
  assert.equal(json.pointChange, null);
  assert.equal(json.turnoverNpr, 4232407613.56);
});

test('captures directional NEPSE point moves when index is absent', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('merolagani.com')) {
      return new Response(JSON.stringify(MARKET_SUMMARY_PAYLOAD), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (value.includes('sharesansar.com')) {
      return new Response('blocked', { status: 503 });
    }
    if (value.includes('news.google.com')) {
      const rss = `<?xml version="1.0"?>
        <rss version="2.0"><channel>
          <item>
            <title>Daily turnover slips while NEPSE soars 21.62 points</title>
            <pubDate>Tue, 24 Feb 2026 11:00:00 GMT</pubDate>
            <source>myRepublica</source>
          </item>
        </channel></rss>`;
      return new Response(rss, {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${value}`);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest());
  assert.equal(response.status, 200);
  const json = await response.json();

  assert.equal(json.nepseIndex, null);
  assert.equal(json.pointChange, 21.62);
  assert.equal(json.headlineSource, 'myRepublica');
});

test('prefers ShareSansar live index when available', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('merolagani.com')) {
      return new Response(JSON.stringify(MARKET_SUMMARY_PAYLOAD), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (value.includes('news.google.com')) {
      return new Response('<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>', {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      });
    }
    if (value.endsWith('sharesansar.com/')) {
      return new Response(
        '<meta name="_token" content="abc123" />',
        {
          status: 200,
          headers: {
            'Content-Type': 'text/html',
            'set-cookie': 'XSRF-TOKEN=token123; Path=/, sharesansar_session=session123; Path=/',
          },
        },
      );
    }
    if (value.includes('sharesansar.com/home-indices')) {
      return new Response(`
        <h5>As of <span class="text-org">2026-02-24</span></h5>
        <table><tbody>
          <tr>
            <td>NEPSE Index</td>
            <td class="text-center">2,638.60</td>
            <td class="text-center">21.62</td>
          </tr>
        </tbody></table>
      `, {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${value}`);
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest());
  assert.equal(response.status, 200);
  const json = await response.json();

  assert.equal(json.nepseIndex, 2638.6);
  assert.equal(json.pointChange, 21.62);
  assert.equal(json.asOf, '2026-02-24');
  assert.match(json.source, /sharesansar/i);
});
