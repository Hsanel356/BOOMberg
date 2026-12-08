import { once } from 'node:events';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from './api.mjs';
import { INSTRUMENTS, RANGES } from './universe.mjs';

async function localApi(t, options) {
  const api = createApi(options);
  const server = createServer(async (req, res) => {
    if (await api(req, res)) return;
    res.writeHead(404);
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, request) => fetch('http://127.0.0.1:' + server.address().port + path, request);
}

function jsonResponse(data) {
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}

test('default dashboard works offline and each chart ends at its demo quote', async (t) => {
  let upstreamRequests = 0;
  const api = await localApi(t, { env: {}, fetchImpl: async () => { upstreamRequests += 1; return new Response(null, { status: 501 }); } });
  const market = await (await api('/api/markets')).json();
  assert.equal(market.data.length, INSTRUMENTS.length);
  assert.equal(market.mode, 'demo');
  const lengths = {};
  const chartRequests = market.data.flatMap((quote) => Object.keys(RANGES).map(async (range) => {
    const data = await (await api('/api/history?symbol=' + quote.symbol + '&range=' + range)).json();
    assert.equal(data.mode, 'demo');
    assert.equal(data.data.points.at(-1).close, quote.price);
    if (quote.symbol === 'AAPL') lengths[range] = data.data.points.length;
    for (const point of data.data.points) {
      assert.ok(point.low > 0 && point.low <= Math.min(point.open, point.close));
      assert.ok(point.high >= Math.max(point.open, point.close));
    }
  }));
  await Promise.all(chartRequests);
  assert.ok(lengths['1D'] > lengths['1W'] && lengths['1M'] > lengths['1W']);
  assert.ok(lengths['1Y'] > lengths['3M'] && lengths['3M'] > lengths['1M']);
  assert.equal(upstreamRequests, 0);
});

test('HTTP API filters quotes, exports provenance, and rejects invalid requests', async (t) => {
  const api = await localApi(t, { env: {} });
  const quote = await (await api('/api/quote?symbol=eurusd')).json();
  assert.equal(quote.data.symbol, 'EURUSD');
  assert.equal(quote.data.currency, 'USD');
  const exportRequest = await api('/api/history?symbol=AAPL&range=1D&format=csv');
  assert.match(exportRequest.headers.get('content-type'), /text\/csv/);
  assert.match(exportRequest.headers.get('content-disposition'), /AAPL-1D-history\.csv/);
  const body = await exportRequest.text();
  assert.match(body, /source,mode,timing,as_of\r\n/);
  assert.match(body, /BOOMberg synthetic demo,demo,synthetic,/);
  for (const [path, status, code] of [
    ['/api/missing', 404, 'ENDPOINT_NOT_FOUND'],
    ['/api/history', 400, 'SYMBOL_REQUIRED'],
    ['/api/history?symbol=AAPL&range=2M', 400, 'INVALID_RANGE'],
    ['/api/news?format=csv', 400, 'INVALID_FORMAT'],
    ['/api/quote?symbol=DOESNOTEXIST', 404, 'SYMBOL_NOT_FOUND'],
  ]) {
    const response = await api(path);
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
  const post = await api('/api/markets', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');
});

test('reference rates are labeled and duplicate requests share one upstream call', async (t) => {
  let calls = 0;
  const api = await localApi(t, {
    env: { BOOMBERG_ENABLE_FRANKFURTER: '1' },
    fetchImpl: async (url) => {
      assert.equal(url.host, 'api.frankfurter.dev');
      assert.equal(url.searchParams.get('providers'), 'ecb');
      calls += 1;
      return jsonResponse([{ date: '2026-12-01', rate: 1.17 }, { date: '2026-12-02', rate: 1.19 }]);
    },
  });
  const [first, second] = await Promise.all(['/api/quote', '/api/markets'].map(
    async (path) => (await api(path + '?symbol=EURUSD')).json(),
  ));
  assert.equal(calls, 1);
  assert.equal(first.data.timing, 'reference');
  assert.equal(first.data.asOf, '2026-12-02T00:00:00.000Z');
  assert.equal(first.data.price, 1.19);
  assert.deepEqual(second.data[0], first.data);
  const intraday = await (await api('/api/history?symbol=EURUSD&range=1D')).json();
  assert.equal(intraday.mode, 'demo');
  assert.match(intraday.warnings[0], /daily reference rates/);
});

test('malformed provider bars fall back to demo without leaking upstream details', async (t) => {
  const api = await localApi(t, {
    env: { BOOMBERG_TWELVE_DATA_KEY: 'test-secret' },
    fetchImpl: async () => jsonResponse({ values: [
      { datetime: '2026-12-01', open: '0', close: '0', high: '0', low: '0' },
      { datetime: '2026-12-02', open: '-1', close: '-1', high: '-1', low: '-1' },
    ] }),
  });
  const quote = await (await api('/api/quote?symbol=AAPL')).json();
  assert.equal(quote.mode, 'demo');
  assert.ok(quote.data.price > 0 && quote.warnings.length);
  assert.doesNotMatch(JSON.stringify(quote), /test-secret/);
});

test('news and series adapters normalize safe links and missing macro observations', async (t) => {
  const api = await localApi(t, {
    env: { BOOMBERG_FINNHUB_KEY: 'news-secret', BOOMBERG_FRED_KEY: 'macro-secret' },
    fetchImpl: async (url, options) => {
      if (url.host === 'finnhub.io') {
        assert.equal(options.headers['X-Finnhub-Token'], 'news-secret');
        return jsonResponse([
          { id: 2, datetime: 1_800_000_000, headline: 'A report', url: 'https://example.com/article' },
          { id: 1, datetime: 1_799_900_000, headline: 'Invalid link', url: 'javascript:application()' },
        ]);
      }
      assert.equal(url.searchParams.get('api_key'), 'macro-secret');
      return jsonResponse({ observations: [
        { date: '2026-11-25', value: '4.21' },
        { date: '2026-11-24', value: '.' },
        { date: '2026-11-23', value: '4.15' },
      ] });
    },
  });
  const news = await (await api('/api/news?symbol=AAPL')).json();
  assert.equal(news.timing, 'published');
  assert.equal(news.data[0].url, 'https://example.com/article');
  assert.equal(news.data[1].url, null);
  const economics = await (await api('/api/economics')).json();
  assert.equal(economics.mode, 'live');
  assert.equal(economics.data[0].previous, 4.15);
});
