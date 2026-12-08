import { createMarketData } from './data.mjs';
import { createEdgarResearch, supportsResearch } from './research/edgar.mjs';
import { RANGES, SYMBOLS } from './universe.mjs';

const routes = new Set(['/api/health', '/api/markets', '/api/quote', '/api/history', '/api/news', '/api/economics', '/api/providers', '/api/research']);
const exportable = new Set(['/api/markets', '/api/history', '/api/economics']);

function jsonResponse(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(value));
  return true;
}

function errorResponse(res, status, code, message) {
  return jsonResponse(res, status, { error: { code, message } });
}

function csvCell(value) {
  const field = String(value ?? '');
  return /[,\r\n"]/.test(field) ? '"' + field.replaceAll('"', '""') + '"' : field;
}

function csvHistory({ data, ...metadata }) {
  const headers = ['symbol', 'range', 'time_utc', 'open', 'high', 'low', 'close', 'volume', 'source', 'mode', 'timing', 'as_of'];
  const rows = data.points.map((point) => [
    data.symbol, data.range, point.time, point.open, point.high, point.low, point.close, point.volume,
    metadata.source, metadata.mode, metadata.timing, metadata.asOf,
  ]);
  return [data.symbol + '-' + data.range + '-history.csv', headers, rows];
}

function csvMarkets({ data }) {
  const headers = ['symbol', 'name', 'asset_class', 'price', 'change', 'change_percent', 'currency', 'source', 'mode', 'timing', 'as_of'];
  const rows = data.map((item) => [
    item.symbol, item.name, item.assetClass, item.price, item.change, item.changePercent, item.currency,
    item.source, item.mode, item.timing, item.asOf,
  ]);
  return ['boomberg-markets.csv', headers, rows];
}

function csvEconomics({ data }) {
  const headers = ['id', 'title', 'region', 'unit', 'value', 'previous', 'observed_at', 'source', 'mode', 'timing'];
  const rows = data.map((item) => [
    item.id, item.title, item.region, item.unit, item.value, item.previous, item.observedAt, item.source, item.mode, item.timing,
  ]);
  return ['boomberg-economics.csv', headers, rows];
}

const csv = { '/api/markets': csvMarkets, '/api/history': csvHistory, '/api/economics': csvEconomics };

function csvResponse(res, [filename, headers, rows]) {
  const body = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="' + filename + '"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
  return true;
}

export function createApi(options) {
  const service = createMarketData(options);
  const edgar = createEdgarResearch(options);
  return async function api(req, res) {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      return errorResponse(res, 400, 'INVALID_REQUEST', 'The request target is invalid.');
    }
    const { pathname, searchParams } = url;
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return false;
    if (!routes.has(pathname)) return errorResponse(res, 404, 'ENDPOINT_NOT_FOUND', 'API endpoint not found.');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return errorResponse(res, 405, 'METHOD_NOT_ALLOWED', 'This endpoint supports GET.');
    }

    const format = searchParams.get('format') ?? 'json';
    if (format !== 'json' && (format !== 'csv' || !exportable.has(pathname))) {
      return errorResponse(res, 400, 'INVALID_FORMAT', 'This endpoint does not support the requested format.');
    }
    const symbol = searchParams.get('symbol')?.trim().toUpperCase();
    const range = searchParams.get('range')?.toUpperCase() ?? '1M';
    const instrument = symbol ? SYMBOLS.get(symbol) : undefined;
    if (symbol && !instrument) return errorResponse(res, 404, 'SYMBOL_NOT_FOUND', 'Symbol not found in the BOOMberg catalog.');
    if (!instrument && (pathname === '/api/quote' || pathname === '/api/history' || pathname === '/api/research')) {
      return errorResponse(res, 400, 'SYMBOL_REQUIRED', 'Provide a symbol in the query string.');
    }
    if (pathname === '/api/research' && !supportsResearch(symbol)) {
      return errorResponse(res, 404, 'RESEARCH_UNAVAILABLE', 'SEC EDGAR company research is unavailable for this instrument.');
    }
    if (pathname === '/api/history' && !Object.hasOwn(RANGES, range)) {
      return errorResponse(res, 400, 'INVALID_RANGE', 'Range must be 1D, 1W, 1M, 3M, or 1Y.');
    }

    try {
      let payload;
      switch (pathname) {
        case '/api/markets':
          payload = await service.markets(instrument);
          break;
        case '/api/quote':
          payload = await service.markets(instrument);
          payload = { ...payload, data: payload.data[0] };
          break;
        case '/api/history':
          payload = await service.history(instrument, range);
          break;
        case '/api/news':
          payload = await service.news(instrument);
          break;
        case '/api/economics':
          payload = await service.economics();
          break;
        case '/api/providers':
          payload = service.providers();
          payload.data.push(edgar.provider);
          break;
        case '/api/research':
          payload = await edgar.research(instrument);
          break;
        case '/api/health':
          payload = service.health();
          break;
      }
      if (format === 'csv') return csvResponse(res, csv[pathname](payload));
      return jsonResponse(res, 200, payload);
    } catch {
      return errorResponse(res, 500, 'INTERNAL_ERROR', 'The data request could not be completed.');
    }
  };
}

let defaultApi;
export function handleApi(req, res) {
  defaultApi ??= createApi();
  return defaultApi(req, res);
}
