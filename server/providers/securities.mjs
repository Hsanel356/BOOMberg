import { isoDate, quote, timestamp, toNumber } from '../universe.mjs';
import { endpoint } from './http.mjs';

const TWELVE_DATA = 'https://api.twelvedata.com';
const FRANKFURTER = 'https://api.frankfurter.dev';
const COINBASE = 'https://api.exchange.coinbase.com';
export const SECURITIES_SOURCES = {
  twelve: 'Twelve Data historical bars',
  frankfurter: 'Frankfurter · ECB reference rates',
  coinbaseQuote: 'Coinbase Exchange trade snapshot',
  coinbaseHistory: 'Coinbase Exchange historical candles',
};

const TWELVE_INTERVALS = { '1D': '15min', '1W': '1h', '1M': '1day', '3M': '1day', '1Y': '1day' };
const COINBASE_INTERVALS = { '1D': 300, '1W': 3600, '1M': 86_400, '3M': 86_400, '1Y': 86_400 };

function isCandle(candle) {
  return candle.time !== null
    && [candle.open, candle.high, candle.low, candle.close].every((value) => value > 0)
    && candle.high >= Math.max(candle.open, candle.close)
    && candle.low <= Math.min(candle.open, candle.close);
}

function normalizeCandles(candles) {
  const byTime = new Map();
  for (const candle of candles) {
    if (isCandle(candle)) byTime.set(candle.time, candle);
  }
  return [...byTime.values()].sort((first, second) => first.time.localeCompare(second.time));
}

function twelvePoint(record) {
  const providerTime = typeof record.datetime === 'string' ? record.datetime.replace(' ', 'T') : '';
  const utcTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(providerTime) ? providerTime + 'Z' : providerTime;
  const candle = {
    time: timestamp(utcTime),
    open: toNumber(record.open),
    high: toNumber(record.high),
    low: toNumber(record.low),
    close: toNumber(record.close),
  };
  const volume = toNumber(record.volume);
  if (volume !== null) candle.volume = volume;
  return candle;
}

function readTwelveSeries(payload) {
  if (!Array.isArray(payload?.values)) return [];
  return normalizeCandles(payload.values.filter((value) => value && typeof value === 'object').map(twelvePoint));
}

export async function fetchTwelveQuotes(json, instruments, token) {
  const symbolList = instruments.map((instrument) => instrument.symbol).join(',');
  const url = endpoint(TWELVE_DATA, '/time_series', { symbol: symbolList, interval: '1day', outputsize: 3, apikey: token, order: 'DESC' });
  const payload = await json(url);
  const result = {};
  for (const instrument of instruments) {
    const series = readTwelveSeries(instruments.length === 1 ? payload : payload?.[instrument.symbol]);
    if (series.length >= 2) {
      const current = series.at(-1);
      result[instrument.symbol] = quote(
        instrument, current.close, series.at(-2).close, current.time, SECURITIES_SOURCES.twelve, 'live', 'historical',
      );
    }
  }
  if (Object.keys(result).length === 0) throw new Error('No price history');
  return result;
}

export async function fetchTwelveHistory(json, instrument, token, range, cutoff) {
  const interval = TWELVE_INTERVALS[range];
  const params = {
    symbol: instrument.symbol,
    interval,
    outputsize: 400,
    timezone: 'UTC',
    apikey: token,
  };
  // For a one-day request return the most recent session even on a market holiday.
  if (range === '1D') params.outputsize = 26;
  else params.start_date = isoDate(cutoff);
  const result = await json(endpoint(TWELVE_DATA, '/time_series', params));
  const points = readTwelveSeries(result);
  if (points.length < 2) throw new Error('Insufficient price history');
  if (range !== '1D') return points;
  const session = points.at(-1).time.slice(0, 10);
  const sessionPoints = points.filter((point) => point.time.startsWith(session));
  if (sessionPoints.length < 2) throw new Error('Insufficient intraday price history');
  return sessionPoints;
}

export async function fetchReferenceRates(json, instrument, start, end) {
  const [base, counter] = instrument.fx;
  const payload = await json(endpoint(FRANKFURTER, '/v2/rates', {
    base,
    quotes: counter,
    providers: 'ecb',
    from: isoDate(start),
    to: isoDate(end),
  }));
  if (!Array.isArray(payload)) throw new Error('Invalid FX series');
  const points = normalizeCandles(payload.map((record) => {
    const rate = toNumber(record?.rate);
    return { time: timestamp(record?.date), open: rate, high: rate, low: rate, close: rate };
  }));
  if (points.length < 2) throw new Error('Insufficient FX observations');
  return points;
}

export async function fetchCoinbaseQuote(json, instrument) {
  const product = '/products/' + instrument.coinbase;
  const [ticker, stats] = await Promise.all([
    json(endpoint(COINBASE, product + '/ticker')),
    json(endpoint(COINBASE, product + '/stats')),
  ]);
  const price = toNumber(ticker?.price);
  const previous = toNumber(stats?.open);
  const time = timestamp(ticker?.time);
  if (!(price > 0) || !(previous > 0) || time === null) throw new Error('Missing product trade data');
  return quote(instrument, price, previous, time, SECURITIES_SOURCES.coinbaseQuote, 'live', 'snapshot');
}

function coinbasePoint([time, low, high, open, close, volume]) {
  const candle = {
    time: typeof time === 'number' ? timestamp(time * 1000) : null,
    low: toNumber(low),
    high: toNumber(high),
    open: toNumber(open),
    close: toNumber(close),
  };
  const amount = toNumber(volume);
  if (amount !== null) candle.volume = amount;
  return candle;
}

export async function fetchCoinbaseHistory(json, instrument, range, start, end) {
  const granularity = COINBASE_INTERVALS[range];
  const maxDuration = granularity * 1000 * 299;
  const requests = [];
  for (let from = start; from < end; from += maxDuration) {
    requests.push(json(endpoint(COINBASE, '/products/' + instrument.coinbase + '/candles', {
      granularity,
      start: new Date(from).toISOString(),
      end: new Date(Math.min(from + maxDuration, end)).toISOString(),
    })));
  }
  const responses = await Promise.all(requests);
  const points = normalizeCandles(responses.flatMap((rows) => {
    if (!Array.isArray(rows)) throw new Error('Invalid product candle data');
    return rows.filter(Array.isArray).map(coinbasePoint);
  })).filter((point) => Date.parse(point.time) >= start && Date.parse(point.time) <= end);
  if (points.length < 2) throw new Error('Insufficient product candle data');
  return points;
}
