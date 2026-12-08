export const SOURCE = 'BOOMberg synthetic demo';
export const DEMO_AS_OF = '2026-12-04T21:00:00.000Z';

export const INSTRUMENTS = [
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'Equity', currency: 'USD', price: 228.68, changePercent: 1.24, twelve: true },
  { symbol: 'MSFT', name: 'Microsoft Corp.', assetClass: 'Equity', currency: 'USD', price: 423.80, changePercent: 0.76, twelve: true },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', assetClass: 'Equity', currency: 'USD', price: 142.88, changePercent: 2.35, twelve: true },
  { symbol: 'TSLA', name: 'Tesla Inc.', assetClass: 'Equity', currency: 'USD', price: 248.50, changePercent: -0.91, twelve: true },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', assetClass: 'Equity', currency: 'USD', price: 196.45, changePercent: 0.44, twelve: true },
  { symbol: 'GOOGL', name: 'Alphabet Inc. Class A', assetClass: 'Equity', currency: 'USD', price: 178.10, changePercent: 0.35, twelve: true },
  { symbol: 'META', name: 'Meta Platforms Inc.', assetClass: 'Equity', currency: 'USD', price: 580.48, changePercent: -0.48, twelve: true },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', assetClass: 'Equity', currency: 'USD', price: 232.64, changePercent: 0.67, twelve: true },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', assetClass: 'Index', currency: 'USD', price: 580.72, changePercent: 0.61, twelve: true },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', assetClass: 'Index', currency: 'USD', price: 495.68, changePercent: 0.89, twelve: true },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial Average ETF Trust', assetClass: 'Index', currency: 'USD', price: 422.81, changePercent: 0.32, twelve: true },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', assetClass: 'Fixed Income', currency: 'USD', price: 93.25, changePercent: -0.42, twelve: true },
  { symbol: 'EURUSD', name: 'Euro / US Dollar', assetClass: 'FX', currency: 'USD', price: 1.0872, changePercent: 0.18, fx: ['EUR', 'USD'] },
  { symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', assetClass: 'FX', currency: 'JPY', price: 149.32, changePercent: -0.21, fx: ['USD', 'JPY'] },
  { symbol: 'GBPUSD', name: 'British Pound / US Dollar', assetClass: 'FX', currency: 'USD', price: 1.2648, changePercent: 0.12, fx: ['GBP', 'USD'] },
  { symbol: 'GLD', name: 'SPDR Gold Shares ETF', assetClass: 'Commodity', currency: 'USD', price: 232.57, changePercent: 0.73, twelve: true },
  { symbol: 'USO', name: 'United States Oil Fund LP', assetClass: 'Commodity', currency: 'USD', price: 75.40, changePercent: -1.08, twelve: true },
  { symbol: 'BTCUSD', name: 'Bitcoin / US Dollar', assetClass: 'Crypto', currency: 'USD', price: 67_458.20, changePercent: 1.90, coinbase: 'BTC-USD' },
  { symbol: 'ETHUSD', name: 'Ether / US Dollar', assetClass: 'Crypto', currency: 'USD', price: 2_568.40, changePercent: -0.83, coinbase: 'ETH-USD' },
];

export const SYMBOLS = new Map(INSTRUMENTS.map((instrument) => [instrument.symbol, instrument]));
export const DAY = 86_400_000;
export const RANGES = { '1D': 1, '1W': 7, '1M': 30, '3M': 90, '1Y': 365 };

export const INDICATORS = [
  { id: 'FEDFUNDS', title: 'Effective federal funds rate', region: 'US', unit: '%', value: 3.64, previous: 3.88, observedAt: '2026-11-01' },
  { id: 'DGS10', title: '10-year Treasury yield', region: 'US', unit: '%', value: 4.12, previous: 4.16, observedAt: '2026-12-04' },
  { id: 'UNRATE', title: 'Unemployment rate', region: 'US', unit: '%', value: 4.2, previous: 4.1, observedAt: '2026-11-01' },
  { id: 'CPIAUCSL', title: 'Consumer Price Index', region: 'US', unit: 'Index (1982–84 = 100)', value: 325.6, previous: 324.9, observedAt: '2026-11-01' },
  { id: 'PAYEMS', title: 'Total nonfarm payrolls', region: 'US', unit: 'Thousands', value: 159_421, previous: 159_302, observedAt: '2026-11-01' },
  { id: 'GDPC1', title: 'Real gross domestic product', region: 'US', unit: 'Billions of chained 2017 USD', value: 24_165, previous: 24_018, observedAt: '2026-07-01' },
];

export function isoDate(time) {
  return new Date(time).toISOString().slice(0, 10);
}

export function toNumber(input) {
  if ((typeof input !== 'string' && typeof input !== 'number') || String(input).trim() === '') return null;
  const parsed = Number(input);
  return Number.isFinite(parsed) ? parsed : null;
}

export function timestamp(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const time = new Date(input);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

export function quote(instrument, price, previous, asOf, source, mode, timing) {
  const { symbol, name, assetClass, currency } = instrument;
  const change = Number((price - previous).toFixed(6));
  const changePercent = previous === 0 ? 0 : Number(((change / previous) * 100).toFixed(4));
  return { symbol, name, assetClass, price, change, changePercent, currency, source, mode, timing, asOf };
}
