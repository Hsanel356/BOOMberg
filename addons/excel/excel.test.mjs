import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { registerCustomFunctions } from './functions.mjs';
import { createExcelServer } from './server.mjs';
import { writeWorkbookSheet } from './taskpane.mjs';

const asOf = '2026-12-01T22:00:00.000Z';
const metadata = { source: 'BOOMberg fixtures', mode: 'demo', asOf, timing: 'synthetic', warnings: [] };
const quote = {
  symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'Equity', price: 250.5,
  change: 5.5, changePercent: 2.24, currency: 'USD', ...metadata,
};
const history = {
  symbol: 'AAPL', range: '1M', points: [{ time: asOf, open: 245, high: 251, low: 244, close: 250.5, volume: 995 }],
};

function register() {
  const registered = new Map();
  class WorksheetError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  registerCustomFunctions({
    associate: (id, method) => registered.set(id, method),
    Error: WorksheetError,
    ErrorCode: { invalidValue: '#VALUE!', notAvailable: '#N/A' },
  });
  return registered;
}

test('workbook formulas match metadata and preserve data provenance', async (t) => {
  const definitions = JSON.parse(await readFile(new URL('functions.json', import.meta.url), 'utf8'));
  const formulas = register();
  assert.deepEqual([...formulas.keys()], definitions.functions.map(({ id }) => id));
  const fetchMock = t.mock.method(globalThis, 'fetch', async (path) => {
    if (path === '/api/quote?symbol=AAPL') return Response.json({ data: quote, ...metadata });
    assert.equal(path, '/api/history?symbol=AAPL&range=1M');
    return Response.json({ data: history, ...metadata });
  });

  const fieldValues = await Promise.all(['price', 'mode', 'source'].map((field) => formulas.get('QUOTE')(' aapl ', field)));
  assert.deepEqual(fieldValues, [250.5, 'demo', 'BOOMberg fixtures']);
  assert.equal(fetchMock.mock.callCount(), 1);
  const rows = await formulas.get('HISTORY')('AAPL', '1m');
  assert.deepEqual(rows[1], ['AAPL', asOf, 245, 251, 244, 250.5, 995, 'demo', 'BOOMberg fixtures', asOf, 'synthetic']);
});

test('custom functions report invalid arguments and unavailable data through Excel errors', async (t) => {
  const formulas = register();
  t.mock.method(globalThis, 'fetch', async (path) => path.startsWith('/api/quote')
    ? Response.json({ error: { code: 'SYMBOL_NOT_FOUND', message: 'Symbol was not found.' } }, { status: 404 })
    : Response.json({ error: { code: 'API_UNAVAILABLE', message: 'Connect the terminal.' } }, { status: 502 }));
  assert.equal((await formulas.get('QUOTE')('AAPL', 'foo')).code, '#VALUE!');
  assert.equal((await formulas.get('QUOTE')('XXX')).code, '#VALUE!');
  assert.equal((await formulas.get('HISTORY')('AAPL', '4Y')).code, '#VALUE!');
  assert.equal((await formulas.get('HISTORY')('AAPL', '1M')).code, '#N/A');
});

test('task pane writes a fresh sheet and preserves literal text in range values', async () => {
  const ranges = new Map();
  let additions = 0;
  let activated = false;
  let synced = false;
  const sheet = {
    name: 'Sheet2',
    getRange(address) {
      const range = { format: { font: {}, fill: {}, autofitColumns() {} } };
      ranges.set(address, range);
      return range;
    },
    activate() { activated = true; },
    load(property) { assert.equal(property, 'name'); },
  };
  const excel = {
    run: async (callback) => callback({
      workbook: { worksheets: { add() { additions += 1; return sheet; } } },
      async sync() { synced = true; },
    }),
  };
  const sheetName = await writeWorkbookSheet(excel, [['Source', 'Price'], ['=LOG(2)', -3]]);
  assert.equal(additions, 1);
  assert.equal(sheetName, 'Sheet2');
  assert.deepEqual(ranges.get('A1:B2').values, [['Source', 'Price'], ["'=LOG(2)", -3]]);
  assert.equal(ranges.get('A1:B1').format.font.bold, true);
  assert.equal(activated && synced, true);
});

function readHttps(port, cert, path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, path, ca: cert, servername: 'localhost', ...options,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({
        status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('trusted HTTPS serves manifest assets and proxies only approved local routes', async (t) => {
  const available = spawnSync('openssl', ['version']);
  if (available.status !== 0) {
    t.skip('OpenSSL is needed to generate an ephemeral HTTPS test certificate.');
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), 'boomberg-excel-test-'));
  const certPath = join(directory, 'cert.pem');
  const keyPath = join(directory, 'key.pem');
  t.after(async () => {
    await Promise.all([rm(certPath, { force: true }), rm(keyPath, { force: true })]);
    await rmdir(directory);
  });
  const generated = spawnSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost', '-keyout', keyPath, '-out', certPath,
  ]);
  assert.equal(generated.status, 0, generated.stderr?.toString());
  const [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);

  let receivedPath;
  const upstream = createServer((req, res) => {
    receivedPath = req.url;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: history, ...metadata }));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => new Promise((resolve) => upstream.close(resolve)));
  const server = createExcelServer({ cert, key, apiPort: upstream.address().port }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const load = (path, options) => readHttps(server.address().port, cert, path, options);

  const [manifest, pane, css, functions, icons, response, denied, foreign, method, asset] = await Promise.all([
    load('/manifest.xml'), load('/taskpane.html'), load('/taskpane.css'), load('/functions.mjs'),
    Promise.all([16, 32, 80].map((size) => load(`/icon-${size}.png`))),
    load('/api/history?symbol=AAPL&range=1M'),
    load('/api/providers'),
    load('/api/quote?symbol=AAPL', { headers: { Origin: 'https://other.invalid' } }),
    load('/api/quote?symbol=AAPL', { method: 'POST' }),
    load('/key.pem'),
  ]);
  assert.match(manifest.body, /VersionOverridesV1_0/);
  assert.match(pane.body, /id="import-form"/);
  assert.equal(css.headers['content-type'], 'text/css; charset=utf-8');
  assert.equal(functions.headers['content-type'], 'text/javascript; charset=utf-8');
  assert.ok(icons.every((icon) => icon.headers['content-type'] === 'image/png'));
  assert.deepEqual(JSON.parse(response.body), { data: history, ...metadata });
  assert.equal(receivedPath, '/api/history?symbol=AAPL&range=1M');
  assert.equal(denied.status, 404);
  assert.equal(foreign.status, 403);
  assert.equal(method.status, 405);
  assert.equal(asset.status, 404);
});
