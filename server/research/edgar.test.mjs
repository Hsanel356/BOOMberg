import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApi } from '../api.mjs';

const CONTACT = 'Research Tool contact@example.test';
const ANNUAL = '0000320193-26-000100';
const QUARTERLY = '0000320193-26-000080';
const OLD_AMENDMENT = '0000320193-26-000101';
const missingResponse = () => new Response(null, { status: 503 });

async function localApi(t, options) {
  const api = createApi(options);
  const server = createServer((req, res) => void api(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path) => fetch('http://127.0.0.1:' + server.address().port + path);
}

function filingsFixture() {
  return {
    filings: { recent: {
      accessionNumber: [OLD_AMENDMENT, ANNUAL, QUARTERLY, '0000320193-26-000079', 'invalid/path'],
      form: ['10-K/A', '10-K', '10-Q', '4', '8-K'],
      filingDate: ['2026-11-18', '2026-10-28', '2026-07-29', '2026-07-28', '2026-07-25'],
      reportDate: ['2025-09-27', '2026-09-26', '2026-06-27', '', '2026-07-24'],
      primaryDocument: ['amendment.htm', 'annual.htm', '../private.htm', 'owner.htm', 'current.htm'],
    } },
  };
}

function factsFixture() {
  const annual = {
    start: '2025-09-28', end: '2026-09-26', filed: '2026-10-28', accn: ANNUAL, form: '10-K', fp: 'FY', val: 440,
  };
  const old = {
    start: '2024-09-29', end: '2025-09-27', filed: '2026-11-18', accn: OLD_AMENDMENT, form: '10-K/A', fp: 'FY', val: 390,
  };
  const quarter = { ...annual, start: '2026-06-28', val: 120 };
  const assets = { end: annual.end, filed: annual.filed, accn: annual.accn, form: annual.form, fp: annual.fp, val: 356 };
  return { facts: { 'us-gaap': {
    RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [old] } },
    Revenues: { units: { USD: [annual, quarter], EUR: [{ ...annual, val: 999 }] } },
    Assets: { units: { USD: [assets] } },
    EarningsPerShareDiluted: { units: { 'USD/shares': [{ ...annual, val: 6.5 }] } },
    NetIncomeLoss: { units: { USD: [old, { ...quarter, form: '10-Q', fp: 'Q4' }] } },
  } } };
}

test('default SEC research is synthetic and rejects missing or unsupported symbols', async (t) => {
  const api = await localApi(t, {
    env: { BOOMBERG_SEC_USER_AGENT: 'malformed contact' },
    fetchImpl: async () => assert.fail('Default research tried to access an upstream service'),
  });
  for (const [path, status, code] of [
    ['/api/research', 400, 'SYMBOL_REQUIRED'],
    ['/api/research?symbol=SOFTUNKNOWN', 404, 'SYMBOL_NOT_FOUND'],
    ['/api/research?symbol=SPY', 404, 'RESEARCH_UNAVAILABLE'],
  ]) {
    const response = await api(path);
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
  const companies = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META', 'JPM'];
  for (const symbol of companies) {
    const result = await (await api('/api/research?symbol=' + symbol.toLowerCase())).json();
    assert.equal(result.data.symbol, symbol);
    assert.equal(result.mode, 'demo');
    assert.equal(result.data.cik, null);
    assert.equal(result.timing, 'synthetic');
    assert.ok(result.data.filings.length > 0 && result.data.facts.length > 0);
    assert.ok([...result.data.filings, ...result.data.facts].every(({ url }) => url === null));
  }
  const { data: providers } = await (await api('/api/providers')).json();
  assert.equal(providers.find(({ id }) => id === 'sec-edgar').enabled, false);
});

test('SEC research maps links and fiscal-year facts and coalesces duplicate upstream requests', async (t) => {
  const calls = [];
  const api = await localApi(t, {
    env: { BOOMBERG_SEC_USER_AGENT: CONTACT },
    fetchImpl: async (url, options) => {
      assert.equal(url.origin, 'https://data.sec.gov');
      assert.equal(options.headers['User-Agent'], CONTACT);
      assert.equal(options.redirect, 'error');
      assert.ok(options.signal instanceof AbortSignal);
      calls.push(url.pathname);
      return Response.json(url.pathname.startsWith('/submissions/') ? filingsFixture() : factsFixture());
    },
  });
  const [result, equivalent] = await Promise.all(Array.from({ length: 2 },
    async () => (await api('/api/research?symbol=AAPL')).json()));
  assert.deepEqual(result, equivalent);
  assert.deepEqual(calls, [
    '/submissions/CIK0000320193.json', '/api/xbrl/companyfacts/CIK0000320193.json',
  ]);
  assert.equal(result.mode, 'live');
  assert.equal(result.source, 'SEC EDGAR');
  assert.equal(result.timing, 'published');
  assert.equal(result.asOf, '2026-11-18T00:00:00.000Z');
  assert.equal(result.data.cik, '0000320193');
  assert.deepEqual(result.data.filings.map(({ accession }) => accession), [OLD_AMENDMENT, ANNUAL, QUARTERLY]);
  assert.match(result.data.filings[1].url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/320193\/\d+\/annual\.htm$/);
  assert.ok(result.data.filings[2].url.endsWith(QUARTERLY + '-index.html'));
  assert.deepEqual(result.data.facts.map(({ id, tag, value, periodStart, periodEnd }) =>
    [id, tag, value, periodStart, periodEnd]), [
    ['revenue', 'Revenues', 440, '2025-09-28', '2026-09-26'],
    ['diluted-eps', 'EarningsPerShareDiluted', 6.5, '2025-09-28', '2026-09-26'],
    ['total-assets', 'Assets', 356, null, '2026-09-26'],
  ]);
  assert.ok(result.data.facts.every(({ taxonomy }) => taxonomy === 'us-gaap'));
  const providers = await (await api('/api/providers')).json();
  assert.equal(providers.data.find(({ id }) => id === 'sec-edgar').enabled, true);
  assert.ok(!JSON.stringify({ result, providers }).includes(CONTACT));
});

test('partial upstream availability preserves public data and total failure falls back to demo', async (t) => {
  const api = await localApi(t, {
    env: { BOOMBERG_SEC_USER_AGENT: CONTACT },
    fetchImpl: async (url) => url.pathname === '/api/xbrl/companyfacts/CIK0000320193.json'
      ? Response.json(factsFixture())
      : missingResponse(),
  });
  const [partial, fallback] = await Promise.all(['AAPL', 'MSFT'].map(
    async (symbol) => (await api('/api/research?symbol=' + symbol)).json(),
  ));
  assert.equal(partial.mode, 'live');
  assert.deepEqual(partial.data.filings, []);
  assert.ok(partial.data.facts.length > 0);
  assert.match(partial.warnings[0], /filings were unavailable/);
  assert.equal(fallback.mode, 'demo');
  assert.equal(fallback.data.cik, null);
  assert.match(fallback.warnings[0], /unavailable.*synthetic/);
});
