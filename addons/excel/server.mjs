import { createServer } from 'node:https';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = new Map([
  ['/', ['taskpane.html', 'text/html; charset=utf-8']],
  ['/taskpane.html', ['taskpane.html', 'text/html; charset=utf-8']],
  ['/taskpane.css', ['taskpane.css', 'text/css; charset=utf-8']],
  ['/taskpane.mjs', ['taskpane.mjs', 'text/javascript; charset=utf-8']],
  ['/data.mjs', ['data.mjs', 'text/javascript; charset=utf-8']],
  ['/functions.mjs', ['functions.mjs', 'text/javascript; charset=utf-8']],
  ['/functions.json', ['functions.json', 'application/json; charset=utf-8']],
  ['/manifest.xml', ['manifest.xml', 'application/xml; charset=utf-8']],
  ['/icon-16.png', ['icon-16.png', 'image/png']],
  ['/icon-32.png', ['icon-32.png', 'image/png']],
  ['/icon-80.png', ['icon-80.png', 'image/png']],
]);
const apiPaths = new Set(['/api/quote', '/api/history']);

function endJson(response, status, code, message) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ error: { code, message } }));
}

export function createExcelServer({ cert, key, apiPort = 4174 }) {
  const upstream = new URL(`http://127.0.0.1:${apiPort}/`);

  return createServer({ cert, key }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');

    const port = request.socket.localPort;
    const allowedHosts = [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`];
    if (!allowedHosts.includes(request.headers.host)) {
      endJson(response, 403, 'FORBIDDEN', 'Use the local Excel add-in address.');
      return;
    }

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      endJson(response, 405, 'METHOD_NOT_ALLOWED', 'Only GET is supported.');
      return;
    }

    let url;
    try {
      url = new URL(request.url, 'https://localhost/');
    } catch {
      endJson(response, 400, 'INVALID_URL', 'Invalid request URL.');
      return;
    }

    if (apiPaths.has(url.pathname)) {
      const { origin } = request.headers;
      if (origin && !allowedHosts.some((host) => origin === `https://${host}`)) {
        endJson(response, 403, 'FORBIDDEN', 'Open the add-in to access its API.');
        return;
      }

      try {
        const upstreamUrl = new URL(url.pathname, upstream);
        upstreamUrl.search = url.search;
        const result = await fetch(upstreamUrl, {
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        const body = await result.json();
        response.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(body));
      } catch {
        endJson(response, 502, 'API_UNAVAILABLE', 'Start the BOOMberg API and try again.');
      }
      return;
    }

    const asset = assets.get(url.pathname);
    if (!asset) {
      endJson(response, 404, 'NOT_FOUND', 'No add-in resource at this address.');
      return;
    }

    const [file, contentType] = asset;
    try {
      const body = await readFile(new URL(file, import.meta.url));
      response.writeHead(200, { 'Content-Type': contentType });
      response.end(body);
    } catch {
      endJson(response, 500, 'ASSET_UNAVAILABLE', 'An add-in file is missing.');
    }
  });
}

async function main() {
  const { BOOMBERG_EXCEL_CERT: certPath, BOOMBERG_EXCEL_KEY: keyPath, BOOMBERG_API_PORT = '4174' } = process.env;
  if (!certPath || !keyPath) {
    throw new Error('Set BOOMBERG_EXCEL_CERT and BOOMBERG_EXCEL_KEY to your localhost TLS PEM files.');
  }
  const apiPort = Number(BOOMBERG_API_PORT);
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
    throw new Error('BOOMBERG_API_PORT must be an integer from 1 to 65535.');
  }
  const [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);
  const server = createExcelServer({ cert, key, apiPort });
  server.on('error', (error) => {
    console.error(`BOOMberg Excel: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(3002, 'localhost', () => {
    console.log(`BOOMberg Excel is listening at https://localhost:3002 (API port ${apiPort}).`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`BOOMberg Excel: ${error.message}`);
    process.exitCode = 1;
  });
}
