import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzePortfolio, analyzeSecurity, compareBenchmark, stressPortfolio } from './index.ts';

const equity = { symbol: 'AAA', assetClass: 'Equity', quantity: 10, costBasis: 100, marketPrice: 110 };
const short = { symbol: 'BBB', assetClass: 'Bond', quantity: -5, costBasis: 70, marketPrice: 50 };

function closeTo(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected ${actual} to be near ${expected}`);
}

test('security returns, full-window averages and sample volatility use the supplied cadence', () => {
  const prices = [
    { time: '2025-01-02', close: 100 },
    { time: '2025-01-03', close: 125 },
    { time: '2025-01-06', close: 100 },
  ];
  const result = analyzeSecurity(prices, { movingAveragePeriod: 2, periodsPerYear: 4 });
  assert.equal(result.latestClose, 100);
  assert.equal(result.periodReturnPct, 0);
  assert.equal(result.latestReturnPct, -20);
  closeTo(result.volatilityPct, Math.log(1.25) * Math.sqrt(2) * 2 * 100);
  assert.deepEqual(result.movingAverage, [
    { time: '2025-01-03', value: 112.5 },
    { time: '2025-01-06', value: 112.5 },
  ]);
});

test('security stats distinguish unavailable metrics from zero', () => {
  assert.deepEqual(analyzeSecurity([]), {
    latestClose: null,
    periodReturnPct: null,
    latestReturnPct: null,
    volatilityPct: null,
    movingAverage: [],
    observations: 0,
  });
  assert.equal(analyzeSecurity([{ time: 1, close: 5 }]).periodReturnPct, null);
  const result = analyzeSecurity([{ time: 1, close: 5 }, { time: 2, close: 5 }]);
  assert.equal(result.periodReturnPct, 0);
  assert.equal(result.volatilityPct, null);
  const three = analyzeSecurity([{ time: 1, close: 5 }, { time: 2, close: 5 }, { time: 3, close: 5 }]);
  assert.equal(three.volatilityPct, 0);
});

test('invalid closes, unordered or duplicate observations, and invalid settings are rejected', () => {
  assert.throws(() => analyzeSecurity([{ time: 1, close: 0 }]), /positive/);
  assert.throws(() => analyzeSecurity([{ time: 1, close: Number.NaN }]), /positive/);
  assert.throws(() => analyzeSecurity([{ time: '2025-02-30', close: 5 }]), /valid ISO/);
  assert.throws(() => analyzeSecurity([{ time: 2, close: 5 }, { time: 1, close: 5 }]), /ascending/);
  assert.throws(() => analyzeSecurity([
    { time: '2025-01-02', close: 5 },
    { time: '2025-01-02T01:00:00+01:00', close: 10 },
  ]), /distinct/);
  assert.throws(() => analyzeSecurity([], { movingAveragePeriod: 1.5 }), /positive integer/);
  assert.throws(() => analyzeSecurity([], { periodsPerYear: Infinity }), /finite/);
});

test('benchmark comparison uses only aligned start and end observations', () => {
  const portfolio = [
    { time: '2025-01-01', close: 2 },
    { time: '2025-01-02', close: 100 },
    { time: '2025-01-03', close: 120 },
    { time: '2025-01-04', close: 200 },
  ];
  const benchmark = [
    { time: Date.parse('2025-01-02') / 1000, close: 100 },
    { time: Date.parse('2025-01-03') / 1000, close: 110 },
    { time: Date.parse('2025-01-05') / 1000, close: 5 },
  ];
  const result = compareBenchmark(portfolio, benchmark);
  assert.equal(result.startTime, '2025-01-02');
  assert.equal(result.endTime, '2025-01-03');
  assert.equal(result.observations, 2);
  assert.equal(result.portfolioReturnPct, 20);
  assert.equal(result.benchmarkReturnPct, 10);
  assert.equal(result.excessReturnPct, 10);
  assert.equal(compareBenchmark(portfolio, benchmark.slice(0, 1)).excessReturnPct, null);
  assert.equal(compareBenchmark(portfolio, []).startTime, null);
});

test('portfolio values aggregate lots and account for cash and short positions', () => {
  const anotherLot = { ...equity, quantity: 2, costBasis: 120 };
  const result = analyzePortfolio([equity, short, anotherLot], 130);
  assert.equal(result.marketValue, 1070);
  assert.equal(result.totalValue, 1200);
  assert.equal(result.costBasis, 890);
  assert.equal(result.unrealizedPnl, 180);
  closeTo(result.unrealizedPnlPct, (180 / 1590) * 100);
  closeTo(result.cashWeightPct, (130 / 1200) * 100);
  assert.equal(result.holdings[1].marketValue, -250);
  assert.equal(result.holdings[1].unrealizedPnl, 100);
  assert.deepEqual(result.exposures.map(({ assetClass, marketValue }) => [assetClass, marketValue]), [
    ['Equity', 1320],
    ['Bond', -250],
  ]);
  closeTo(result.exposures[0].weightPct, 110);
  closeTo(result.exposures.reduce((total, { weightPct }) => total + weightPct, result.cashWeightPct), 100);
});

test('cash-only, zero basis and nonpositive net equity return meaningful null ratios', () => {
  assert.equal(analyzePortfolio([], 100).cashWeightPct, 100);
  assert.equal(analyzePortfolio([], 100).unrealizedPnlPct, null);
  assert.equal(analyzePortfolio([{ ...equity, costBasis: 0 }]).holdings[0].unrealizedPnlPct, null);
  assert.equal(analyzePortfolio([short]).exposures[0].weightPct, null);
  assert.throws(() => analyzePortfolio([{ ...equity, costBasis: -1 }]), /nonnegative/);
  assert.throws(() => analyzePortfolio([equity], Infinity), /finite/);
});

test('stress tests apply simultaneous shocks to signed exposures and preserve cash', () => {
  const results = stressPortfolio([equity, short], [
    { name: 'Selloff', shocks: { Equity: -10, Bond: -4 } },
    { name: 'Equity shock only', shocks: { Equity: -100 } },
    { name: 'Unspecified classes', shocks: { Currency: 20 } },
  ], 150);
  assert.deepEqual(results, [
    { name: 'Selloff', pnl: -100, pnlPct: -10, shockedValue: 900 },
    { name: 'Equity shock only', pnl: -1100, pnlPct: -110.00000000000001, shockedValue: -100 },
    { name: 'Unspecified classes', pnl: 0, pnlPct: 0, shockedValue: 1000 },
  ]);
  assert.throws(() => stressPortfolio([equity], [{ name: 'Invalid', shocks: { Equity: -101 } }]), /-100/);
});
