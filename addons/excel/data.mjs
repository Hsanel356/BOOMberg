export const historyRanges = ['1D', '1W', '1M', '3M', '1Y'];
const pending = new Map();

export class InputError extends Error {}

function symbolKey(value) {
  const symbol = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._:/-]{0,31}$/.test(symbol)) {
    throw new InputError('Enter a BOOMberg symbol such as AAPL.');
  }
  return symbol;
}

function request(path) {
  const previous = pending.get(path);
  if (previous) return previous;

  const work = fetch(path, { headers: { Accept: 'application/json' } })
    .then(async (response) => {
      const body = await response.json();
      if (body?.error?.code === 'SYMBOL_NOT_FOUND') {
        throw new InputError(body.error.message);
      }
      if (!response.ok) throw new Error(body?.error?.message ?? 'BOOMberg is unavailable.');
      if (body?.data == null) throw new Error('BOOMberg returned no data.');
      return body;
    })
    .finally(() => pending.delete(path));
  pending.set(path, work);
  return work;
}

export async function fetchQuote(symbolInput) {
  const symbol = symbolKey(symbolInput);
  const result = await request(`/api/quote?${new URLSearchParams({ symbol })}`);
  return { ...result.data, warnings: result.warnings };
}

export async function fetchHistory(symbolInput, rangeInput) {
  const symbol = symbolKey(symbolInput);
  const range = String(rangeInput).trim().toUpperCase();
  if (!historyRanges.includes(range)) {
    throw new InputError(`Choose a range: ${historyRanges.join(', ')}.`);
  }
  const result = await request(`/api/history?${new URLSearchParams({ symbol, range })}`);
  if (result.data.points.length === 0) throw new Error('No price history is available for that range.');
  return result;
}

export function quoteRows(quote) {
  return [
    ['Symbol', 'Name', 'Asset class', 'Price', 'Change', 'Change %', 'Currency', 'Mode', 'Source', 'As of', 'Timing'],
    [quote.symbol, quote.name, quote.assetClass, quote.price, quote.change, quote.changePercent,
      quote.currency, quote.mode, quote.source, quote.asOf, quote.timing ?? ''],
  ];
}

export function historyRows(result) {
  const { data: { symbol, points }, source, mode, asOf, timing } = result;
  return [
    ['Symbol', 'Time', 'Open', 'High', 'Low', 'Close', 'Volume', 'Mode', 'Source', 'As of', 'Timing'],
    ...points.map(({ time, open, high, low, close, volume }) => [
      symbol, time, open, high, low, close, volume ?? '', mode, source, asOf, timing ?? '',
    ]),
  ];
}

const quoteFields = {
  price: 'price',
  change: 'change',
  changepercent: 'changePercent',
  name: 'name',
  assetclass: 'assetClass',
  currency: 'currency',
  mode: 'mode',
  source: 'source',
  asof: 'asOf',
  timing: 'timing',
};

export async function quoteValue(symbol, field = 'price') {
  const key = String(field || 'price').trim().toLowerCase();
  if (!Object.hasOwn(quoteFields, key)) {
    throw new InputError(`Choose a quote field: ${Object.keys(quoteFields).join(', ')}.`);
  }
  const quote = await fetchQuote(symbol);
  return quote[quoteFields[key]] ?? '';
}
