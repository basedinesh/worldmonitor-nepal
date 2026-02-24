import { strict as assert } from 'node:assert';
import test from 'node:test';
import XLSX from 'xlsx';
import handler from './nepal-economic.js';

function makeRequest() {
  return new Request('https://worldmonitor.app/api/nepal-economic', { method: 'GET' });
}

function makeWorkbookBuffer({
  loanBase = 12,
  loanMax = 15,
  depositBase = 7,
  depositMax = 9,
}) {
  const rows = [
    ['Interest Rate Structure of MFIs as of (Asoj 2082) -Mid October 2025'],
    ['Sectorwise Loan'],
    ['1. Agriculture', loanBase, loanMax],
    ['2. Small & Cottage Industry', loanBase + 0.5, loanMax],
    ['3. Service Industry', loanBase + 1, loanMax - 0.5],
    ['4. Wholesaler Lending', loanBase + 0.25, loanMax - 0.25],
    ['5. Others', loanBase + 0.75, loanMax - 0.75],
    ['Deposits'],
    ['1. Compulsary Saving Deposit', depositBase, depositMax],
    ['2. Optional Saving Deposit', depositBase + 0.25, depositMax],
    ['3. Recurring Deposit', depositBase + 0.5, depositMax - 0.25],
    ['4. Public Deposit :', depositBase + 0.2, depositMax - 0.2],
    ['a. saving', depositBase + 0.15, depositMax - 0.15],
    ['b. Fixed', depositBase + 0.35, depositMax - 0.35],
    ['5. Others', depositBase + 0.1, depositMax - 0.1],
    ['6. Non interest bearing deposits', null, null],
    ['Sectorwise Loan'],
    ['1. Agriculture', loanBase, loanMax],
    ['2. Small & Cottage Industry', loanBase + 0.5, loanMax],
    ['3. Service Industry', loanBase + 1, loanMax - 0.5],
    ['4. Wholesaler Lending', loanBase + 0.25, loanMax - 0.25],
    ['5. Others', loanBase + 0.75, loanMax - 0.75],
    ['Deposits'],
    ['1. Compulsary Saving Deposit', depositBase, depositMax],
    ['2. Optional Saving Deposit', depositBase + 0.25, depositMax],
    ['3. Recurring Deposit', depositBase + 0.5, depositMax - 0.25],
    ['4. Public Deposit :', depositBase + 0.2, depositMax - 0.2],
    ['a. saving', depositBase + 0.15, depositMax - 0.15],
    ['b. Fixed', depositBase + 0.35, depositMax - 0.35],
    ['5. Others', depositBase + 0.1, depositMax - 0.1],
    ['6. Non interest bearing deposits', null, null],
  ];

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

test('returns NRB interest indicators from latest and previous structure files', async (t) => {
  const latestBuffer = makeWorkbookBuffer({
    loanBase: 12.5,
    loanMax: 15.5,
    depositBase: 7.2,
    depositMax: 9.1,
  });
  const previousBuffer = makeWorkbookBuffer({
    loanBase: 12.0,
    loanMax: 15.0,
    depositBase: 7.0,
    depositMax: 8.8,
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const value = String(url);
    if (value.includes('/api/app/v1/posts')) {
      return new Response(JSON.stringify({
        data: {
          payload: [
            {
              post_title: 'Interest rate structure as of ( 2082 Asoj) Mid October 2025',
              post_date: '2025-12-26',
              slug: 'https://files.example/latest.xlsx',
              file_type: 'xlsx',
            },
            {
              post_title: 'Interest rate structure as of ( 2081 Chaitra) Mid April 2025',
              post_date: '2025-06-23',
              slug: 'https://files.example/previous.xlsx',
              file_type: 'xlsx',
            },
          ],
        },
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (value.includes('latest.xlsx')) {
      return new Response(latestBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      });
    }
    if (value.includes('previous.xlsx')) {
      return new Response(previousBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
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

  assert.equal(json.source, 'NRB MFD Interest Structure');
  assert.ok(Array.isArray(json.indicators));
  assert.ok(json.indicators.length >= 3);

  const byId = new Map(json.indicators.map((indicator) => [indicator.id, indicator]));
  assert.ok(byId.has('NRB_LOAN_AVG'));
  assert.ok(byId.has('NRB_DEP_AVG'));
  assert.ok(byId.has('NRB_SPREAD'));

  const loan = byId.get('NRB_LOAN_AVG');
  const dep = byId.get('NRB_DEP_AVG');
  const spread = byId.get('NRB_SPREAD');

  assert.equal(loan.unit, '%');
  assert.equal(dep.unit, '%');
  assert.equal(spread.unit, '%');
  assert.ok(loan.value > dep.value);
});
