import { strict as assert } from 'node:assert';
import test from 'node:test';
import handler from './nepal-commodities.js';

function makeRequest() {
  return new Request('https://worldmonitor.app/api/nepal-commodities', { method: 'GET' });
}

test('maps Nepal metal prices into commodity payload', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (!String(url).includes('gold-silver.sabinmagar.com.np')) {
      throw new Error(`Unexpected URL: ${String(url)}`);
    }
    return new Response(JSON.stringify({
      data: [[
        {
          metal: { name: 'Chapawal Gold' },
          price_per_tola: '314800',
          price_per_ten_gram: '269890',
          date: '2026-02-24',
        },
        {
          metal: { name: 'Silver' },
          price_per_tola: '5585',
          price_per_ten_gram: '4788',
          date: '2026-02-24',
        },
      ]],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const response = await handler(makeRequest());
  assert.equal(response.status, 200);
  const json = await response.json();

  assert.equal(Array.isArray(json.commodities), true);
  assert.equal(json.commodities.length, 2);
  assert.equal(json.commodities[0].display, 'GOLD (NPR/Tola)');
  assert.equal(json.commodities[0].price, 314800);
  assert.equal(json.commodities[1].display, 'SILVER (NPR/Tola)');
  assert.equal(json.commodities[1].price, 5585);
});

