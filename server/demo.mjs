import { DAY, DEMO_AS_OF, INDICATORS, RANGES, SOURCE, quote } from './universe.mjs';

const demoTime = Date.parse(DEMO_AS_OF);
const MINUTE = 60_000;

const DEMO_NEWS = [
  ['global-open', 'Market briefing: equities lead a mixed session', 'In this fictional briefing, large-cap technology shares drive broad equity gains as investors review the latest economic indicators.', ['SPY', 'QQQ', 'DIA'], 12],
  ['chip-outlook', 'Chipmakers advance in the model session', 'A fictional semiconductor demand update lifts shares of several suppliers and supports the technology sector.', ['NVDA', 'QQQ'], 49],
  ['apple-research', 'Apple in focus as analysts revisit revenue assumptions', 'This sample research item illustrates how changes to services revenue assumptions can move a valuation model.', ['AAPL'], 68],
  ['treasury-data', 'Treasuries soften ahead of the model payroll report', 'A sample rates headline links Treasury performance to an upcoming labor-market release in the demonstration.', ['TLT', 'USDJPY', 'EURUSD'], 117],
  ['gold-bid', 'Gold fund gains while oil fund slips in demo trading', 'Illustrative commodity-fund performance shows gold and oil moving in opposite directions during the sample session.', ['GLD', 'USO'], 154],
  ['cloud-demand', 'Cloud outlook supports selected technology shares', 'An illustrative discussion of enterprise spending highlights different exposures across cloud providers.', ['MSFT', 'AMZN', 'GOOGL'], 201],
  ['digital-assets', 'Bitcoin and Ether diverge in the simulated session', 'This sample digital-asset briefing describes how an exchange snapshot appears in the news stream.', ['BTCUSD', 'ETHUSD'], 248],
  ['autos', 'Auto shares ease in the model session', 'A fictional note compares automakers’ pricing and inventory assumptions.', ['TSLA'], 302],
  ['consumer', 'Digital advertising expectations reset in sample research', 'An illustrative report looks at how advertisers could shift budgets between online platforms.', ['META', 'GOOGL'], 358],
  ['banks', 'Banking outlook remains sensitive to the shape of the curve', 'This sample item illustrates the relationship between funding costs and long-term rates.', ['JPM', 'TLT'], 415],
];

// Different instruments and timestamps get a stable pseudo-random value in [0, 1).
function noise(symbol, seed) {
  let state = (seed / MINUTE) | 0;
  for (const letter of symbol) state = Math.imul(state ^ letter.charCodeAt(0), 0x45d9f3b);
  state = Math.imul(state ^ (state >>> 16), 0x45d9f3b);
  return ((state ^ (state >>> 16)) >>> 0) / 2 ** 32;
}

function rounded(value) {
  return Number(value.toFixed(5));
}

function previousClose(instrument) {
  return instrument.price / (1 + instrument.changePercent / 100);
}

export function demoQuote(instrument) {
  return quote(instrument, instrument.price, previousClose(instrument), DEMO_AS_OF, SOURCE, 'demo', 'synthetic');
}

function candle(instrument, time, open, close) {
  const { symbol, assetClass } = instrument;
  const spread = instrument.price * (0.0007 + noise(symbol, time + 31 * MINUTE) * 0.0025);
  const point = {
    time: new Date(time).toISOString(),
    open: rounded(open),
    high: rounded(Math.max(open, close) + spread),
    low: rounded(Math.min(open, close) - spread),
    close: rounded(close),
  };
  if (assetClass !== 'FX') point.volume = Math.round(30_000 + noise(symbol, time - 29 * MINUTE) * 680_000);
  return point;
}

function intraday(instrument) {
  const previous = previousClose(instrument);
  // 15-minute synthetic bars over a standard US trading session.
  const intervals = 26;
  const bars = [];
  let open = previous;
  for (let index = 1; index <= intervals; index += 1) {
    const time = demoTime - (intervals - index) * 15 * MINUTE;
    const progress = index / intervals;
    const variation = Math.sin(progress * Math.PI) * instrument.price * 0.009;
    const change = (noise(instrument.symbol, time) - 0.5) * variation;
    const close = index === intervals ? instrument.price : previous + (instrument.price - previous) * progress + change;
    bars.push(candle(instrument, time, open, close));
    open = close;
  }
  return bars;
}

function daily(instrument, days) {
  const points = [candle(instrument, demoTime, previousClose(instrument), instrument.price)];
  let close = previousClose(instrument);
  const dailyTrend = (0.00008 + noise(instrument.symbol, demoTime - 111 * DAY) * 0.00105);
  for (let time = demoTime - DAY; time > demoTime - DAY * days; time -= DAY) {
    const weekday = new Date(time).getUTCDay();
    if (instrument.assetClass !== 'Crypto' && (weekday === 0 || weekday === 6)) continue;
    const variance = instrument.assetClass === 'FX' ? 0.009 : 0.025;
    const drift = (noise(instrument.symbol, time) - 0.5) * variance - dailyTrend;
    const open = close * (1 + drift);
    points.push(candle(instrument, time, open, close));
    close = open;
  }
  return points.reverse();
}

export function demoHistory(instrument, range) {
  return range === '1D' ? intraday(instrument) : daily(instrument, RANGES[range]);
}

export function demoNews(symbol) {
  const items = DEMO_NEWS.filter(([, , , symbols]) => !symbol || symbols.includes(symbol));
  return items.map(([id, title, summary, symbols, minutes]) => ({
    id,
    title,
    summary,
    symbols,
    publishedAt: new Date(demoTime - minutes * MINUTE).toISOString(),
    source: SOURCE,
    url: null,
  }));
}

export function demoIndicators() {
  return INDICATORS.map((indicator) => ({
    ...indicator,
    observedAt: new Date(indicator.observedAt).toISOString(),
    source: SOURCE,
    mode: 'demo',
    timing: 'synthetic',
  }));
}
