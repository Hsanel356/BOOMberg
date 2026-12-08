import { demoHistory, demoIndicators, demoNews, demoQuote } from './demo.mjs';
import { CONTEXT_SOURCES, fetchFinnhubNews, fetchFredIndicator } from './providers/context.mjs';
import { cacheRequests, getJson } from './providers/http.mjs';
import {
  fetchCoinbaseHistory, fetchCoinbaseQuote, fetchReferenceRates,
  fetchTwelveHistory, fetchTwelveQuotes, SECURITIES_SOURCES,
} from './providers/securities.mjs';
import { DAY, DEMO_AS_OF, INDICATORS, INSTRUMENTS, RANGES, SOURCE, quote } from './universe.mjs';

const MINUTE = 60_000;
const DEFAULT_TWELVE_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'QQQ', 'TLT', 'GLD'];
const CATALOG = [
  { id: 'demo', name: 'BOOMberg Demo', description: 'Original synthetic fixtures for offline analysis and testing.', needsKey: false, capabilities: ['Markets', 'History', 'News', 'Economics'], documentation: '/api/health' },
  { id: 'twelve-data', name: 'Twelve Data', description: 'U.S. equity and ETF OHLCV history and daily bar snapshots. Your plan determines market coverage and delays.', needsKey: true, capabilities: ['Markets', 'History'], documentation: 'https://support.twelvedata.com/en/articles/5620512-how-to-create-a-request' },
  { id: 'frankfurter', name: 'Frankfurter', description: 'Daily ECB reference rates. Reference rates are published observations and carry no exchange volume.', needsKey: false, capabilities: ['FX markets', 'Daily FX history'], documentation: 'https://frankfurter.dev/' },
  { id: 'coinbase', name: 'Coinbase Exchange', description: 'Public exchange trade snapshots and historical candles for BTC-USD and ETH-USD.', needsKey: false, capabilities: ['Crypto markets', 'Crypto history'], documentation: 'https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles' },
  { id: 'fred', name: 'FRED', description: 'Published U.S. macroeconomic observations with the previous available value.', needsKey: true, capabilities: ['Economics'], documentation: 'https://fred.stlouisfed.org/docs/api/fred/series_observations.html' },
  { id: 'finnhub', name: 'Finnhub', description: 'Market and company article metadata. Available categories depend on access.', needsKey: true, capabilities: ['Market news', 'Company news'], documentation: 'https://finnhub.io/docs/api/company-news' },
];

export function envelope(data, source, mode, asOf, warnings = [], timing = 'synthetic') {
  return { data, source, mode, asOf, warnings, timing };
}

function basket(data, dateField, warnings) {
  const external = data.filter((item) => item.mode === 'live');
  if (!external.length) return envelope(data, SOURCE, 'demo', DEMO_AS_OF, warnings);
  const sources = [...new Set(external.map((item) => item.source))];
  const timings = [...new Set(data.map((item) => item.timing))];
  const hasDemo = external.length !== data.length;
  const source = sources.length > 1 || hasDemo ? 'Multiple sources' : sources[0];
  const newest = external.map((item) => item[dateField]).sort().at(-1);
  return envelope(data, source, hasDemo ? 'mixed' : 'live', newest, warnings, timings.length === 1 ? timings[0] : 'mixed');
}

function enabled(value) {
  return ['1', 'true', 'yes'].includes(String(value).toLowerCase());
}

export function createMarketData({ env = process.env, fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const keys = {
    twelve: env.BOOMBERG_TWELVE_DATA_KEY?.trim(),
    fred: env.BOOMBERG_FRED_KEY?.trim(),
    finnhub: env.BOOMBERG_FINNHUB_KEY?.trim(),
  };
  const use = {
    demo: true,
    'twelve-data': Boolean(keys.twelve),
    frankfurter: enabled(env.BOOMBERG_ENABLE_FRANKFURTER),
    coinbase: enabled(env.BOOMBERG_ENABLE_COINBASE),
    fred: Boolean(keys.fred),
    finnhub: Boolean(keys.finnhub),
  };
  const json = getJson(fetchImpl);
  const cached = cacheRequests();

  function rates(instrument, days) {
    return cached('fx:' + instrument.symbol + ':' + days, 60 * MINUTE, () => {
      const end = now();
      return fetchReferenceRates(json, instrument, end - DAY * days, end);
    });
  }

  async function marketQuotes(instruments) {
    // Keep the overview within an eight-credit Twelve Data request. All covered
    // listings remain available through individual quote and history endpoints.
    const twelveInstruments = instruments.filter((instrument) => instrument.twelve
      && (instruments.length === 1 || DEFAULT_TWELVE_SYMBOLS.includes(instrument.symbol)));
    const twelveKey = twelveInstruments.map((instrument) => instrument.symbol).join(',');
    const twelveWork = use['twelve-data'] && twelveInstruments.length
      ? cached('market:' + twelveKey, 15 * MINUTE, () => fetchTwelveQuotes(json, twelveInstruments, keys.twelve))
      : Promise.resolve(null);
    const quotes = await Promise.all(instruments.map(async (instrument) => {
      if (instrument.twelve && use['twelve-data']) {
        return (await twelveWork)?.[instrument.symbol] ?? demoQuote(instrument);
      }
      if (instrument.fx && use.frankfurter) {
        const points = await rates(instrument, 10);
        if (points) {
          const current = points.at(-1);
          return quote(instrument, current.close, points.at(-2).close, current.time, SECURITIES_SOURCES.frankfurter, 'live', 'reference');
        }
      }
      if (instrument.coinbase && use.coinbase) {
        const result = await cached(
          'crypto:' + instrument.symbol, MINUTE, () => fetchCoinbaseQuote(json, instrument),
        );
        if (result) return result;
      }
      return demoQuote(instrument);
    }));
    const warnings = [];
    if (twelveInstruments.some((instrument) => use['twelve-data'] && quotes.find((item) => item.symbol === instrument.symbol)?.mode === 'demo')) {
      warnings.push('Twelve Data did not return every requested snapshot. Those rows use synthetic demo data.');
    }
    if (use['twelve-data'] && instruments.some((instrument) => instrument.twelve) && twelveInstruments.length < instruments.filter((instrument) => instrument.twelve).length) {
      warnings.push('The overview uses up to eight Twelve Data snapshots. Other demo rows can be queried individually.');
    }
    if (use.frankfurter && instruments.some((instrument, index) => instrument.fx && quotes[index].mode === 'demo')) {
      warnings.push('Frankfurter reference rates were unavailable for some pairs. Those rows use synthetic demo data.');
    }
    if (use.coinbase && instruments.some((instrument, index) => instrument.coinbase && quotes[index].mode === 'demo')) {
      warnings.push('Coinbase Exchange snapshots were unavailable for some pairs. Those rows use synthetic demo data.');
    }
    return basket(quotes, 'asOf', warnings);
  }

  async function history(instrument, range) {
    const end = now();
    const start = end - RANGES[range] * DAY;
    const key = 'history:' + instrument.symbol + ':' + range;
    const { symbol } = instrument;
    let points;
    let source;
    let timing = 'historical';
    const warnings = [];
    if (instrument.twelve && use['twelve-data']) {
      source = SECURITIES_SOURCES.twelve;
      points = await cached(key, 15 * MINUTE, () => fetchTwelveHistory(json, instrument, keys.twelve, range, start));
    } else if (instrument.coinbase && use.coinbase) {
      source = SECURITIES_SOURCES.coinbaseHistory;
      points = await cached(key, 5 * MINUTE, () => fetchCoinbaseHistory(json, instrument, range, start, end));
    } else if (instrument.fx && use.frankfurter) {
      source = SECURITIES_SOURCES.frankfurter;
      timing = 'reference';
      if (range === '1D') {
        warnings.push('Frankfurter publishes daily reference rates. The intraday chart uses synthetic demo data.');
      } else {
        points = await rates(instrument, RANGES[range]);
      }
    }
    if (points?.length) return envelope({ symbol, range, points }, source, 'live', points.at(-1).time, warnings, timing);
    if (source && warnings.length === 0) warnings.push(source + ' was unavailable for this request. The chart uses synthetic demo data.');
    return envelope({ symbol, range, points: demoHistory(instrument, range) }, SOURCE, 'demo', DEMO_AS_OF, warnings);
  }

  async function economics() {
    const fallback = demoIndicators();
    if (!use.fred) return basket(fallback, 'observedAt', []);
    const indicators = await Promise.all(INDICATORS.map(async (item, index) => {
      const result = await cached(
        'fred:' + item.id, 60 * MINUTE, () => fetchFredIndicator(json, item, keys.fred),
      );
      return result ?? fallback[index];
    }));
    const warnings = indicators.some((item) => item.mode === 'demo')
      ? ['FRED observations were unavailable for some indicators. Those rows use synthetic demo data.'] : [];
    return basket(indicators, 'observedAt', warnings);
  }

  async function news(instrument) {
    const symbol = instrument?.symbol;
    const warnings = [];
    if (use.finnhub) {
      const companySymbol = instrument?.assetClass === 'Equity' ? symbol : undefined;
      const categories = { Crypto: 'crypto', FX: 'forex' };
      const category = categories[instrument?.assetClass] ?? 'general';
      const result = await cached(
        'news:' + (companySymbol ?? category), 5 * MINUTE,
        () => fetchFinnhubNews(json, companySymbol, category, keys.finnhub, now()),
      );
      if (result) {
        if (symbol && !companySymbol) warnings.push('This is a category feed. Its articles are not specific to the selected instrument.');
        return envelope(result, CONTEXT_SOURCES.finnhub, 'live', result[0]?.publishedAt ?? new Date(now()).toISOString(), warnings, 'published');
      }
      warnings.push('Finnhub news was unavailable. The news feed uses synthetic demo articles.');
    }
    return envelope(demoNews(symbol), SOURCE, 'demo', DEMO_AS_OF, warnings);
  }

  function local(data) {
    return envelope(data, 'BOOMberg local API', 'demo', new Date(now()).toISOString());
  }

  return {
    markets: (instrument) => marketQuotes(instrument ? [instrument] : INSTRUMENTS),
    history,
    economics,
    news,
    providers: () => local(CATALOG.map((provider) => ({ ...provider, enabled: use[provider.id] }))),
    health: () => local({ status: 'ok' }),
  };
}
