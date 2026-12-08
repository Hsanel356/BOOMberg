export interface PriceObservation {
  /** Unix seconds, an ISO calendar date, or an ISO timestamp with a time zone. */
  time: number | string;
  close: number;
}

export interface SecurityOptions {
  movingAveragePeriod?: number;
  /** Bars per year at the series' sampling frequency. Defaults to 252. */
  periodsPerYear?: number;
}

export interface SecurityAnalysis {
  latestClose: number | null;
  periodReturnPct: number | null;
  latestReturnPct: number | null;
  volatilityPct: number | null;
  movingAverage: Array<{ time: PriceObservation['time']; value: number }>;
  observations: number;
}

export interface BenchmarkComparison {
  startTime: PriceObservation['time'] | null;
  endTime: PriceObservation['time'] | null;
  portfolioReturnPct: number | null;
  benchmarkReturnPct: number | null;
  excessReturnPct: number | null;
  observations: number;
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const isoTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i;

function normalizedTime(time: PriceObservation['time']): number {
  if (typeof time === 'number' && Number.isFinite(time)) return time;

  if (typeof time === 'string' && (isoDate.test(time) || isoTimestamp.test(time))) {
    const date = time.slice(0, 10);
    const parsedDate = new Date(date);
    if (Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date) {
      const timestamp = Date.parse(time);
      if (Number.isFinite(timestamp)) return timestamp / 1000;
    }
  }

  throw new RangeError('Price times must be Unix seconds or valid ISO dates or timestamps.');
}

function validatePrices(prices: readonly PriceObservation[]): number[] {
  const times = prices.map(({ time, close }) => {
    if (!Number.isFinite(close) || close <= 0) {
      throw new RangeError('Closing prices must be finite and positive.');
    }
    return normalizedTime(time);
  });

  for (let index = 1; index < times.length; index += 1) {
    if (times[index] <= times[index - 1]) {
      throw new RangeError('Price observations must have distinct times in ascending order.');
    }
  }

  return times;
}

function priceReturnPct(current: number, previous: number): number {
  const result = ((current - previous) / previous) * 100;
  if (!Number.isFinite(result)) throw new RangeError('Price return exceeds the numeric range.');
  return result;
}

/** Price returns are simple. Volatility uses the sample variance of log returns. */
export function analyzeSecurity(
  prices: readonly PriceObservation[],
  { movingAveragePeriod = 20, periodsPerYear = 252 }: SecurityOptions = {},
): SecurityAnalysis {
  if (!Number.isSafeInteger(movingAveragePeriod) || movingAveragePeriod < 1) {
    throw new RangeError('Moving average period must be a positive integer.');
  }
  if (!Number.isFinite(periodsPerYear) || periodsPerYear <= 0) {
    throw new RangeError('Periods per year must be finite and positive.');
  }
  validatePrices(prices);

  const movingAverage: SecurityAnalysis['movingAverage'] = [];
  let average = 0;
  let meanLogReturn = 0;
  let squaredDeviations = 0;

  for (const [index, { time, close }] of prices.entries()) {
    if (index >= movingAveragePeriod) {
      average -= prices[index - movingAveragePeriod].close / movingAveragePeriod;
    }
    average += close / movingAveragePeriod;

    if (index >= movingAveragePeriod - 1) movingAverage.push({ time, value: average });
    if (index === 0) continue;

    const previousClose = prices[index - 1].close;
    const relativeChange = (close - previousClose) / previousClose;
    const logReturn = Number.isFinite(relativeChange) && relativeChange > -1
      ? Math.log1p(relativeChange)
      : Math.log(close) - Math.log(previousClose);
    const deviation = logReturn - meanLogReturn;
    meanLogReturn += deviation / index;
    squaredDeviations += deviation * (logReturn - meanLogReturn);
  }

  const observations = prices.length;
  const latestClose = prices.at(-1)?.close ?? null;
  const periodReturnPct = latestClose !== null && observations > 1
    ? priceReturnPct(latestClose, prices[0].close)
    : null;
  const latestReturnPct = latestClose !== null && observations > 1
    ? priceReturnPct(latestClose, prices[observations - 2].close)
    : null;
  const volatilityPct = observations > 2
    ? Math.sqrt(squaredDeviations / (observations - 2)) * Math.sqrt(periodsPerYear) * 100
    : null;

  return { latestClose, periodReturnPct, latestReturnPct, volatilityPct, movingAverage, observations };
}

/** Compares simple returns over the same observed start and end. Use a cash-flow-adjusted series when needed. */
export function compareBenchmark(
  portfolio: readonly PriceObservation[],
  benchmark: readonly PriceObservation[],
): BenchmarkComparison {
  const portfolioTimes = validatePrices(portfolio);
  const benchmarkTimes = validatePrices(benchmark);
  const benchmarkByTime = new Map(benchmarkTimes.map((time, index) => [time, benchmark[index]]));
  const shared: Array<{ portfolio: PriceObservation; benchmark: PriceObservation }> = [];

  for (const [index, time] of portfolioTimes.entries()) {
    const benchmarkObservation = benchmarkByTime.get(time);
    if (benchmarkObservation) {
      shared.push({ portfolio: portfolio[index], benchmark: benchmarkObservation });
    }
  }

  const first = shared[0];
  const last = shared.at(-1);
  const hasComparablePeriod = shared.length > 1 && first && last;
  const portfolioReturnPct = hasComparablePeriod
    ? priceReturnPct(last.portfolio.close, first.portfolio.close)
    : null;
  const benchmarkReturnPct = hasComparablePeriod
    ? priceReturnPct(last.benchmark.close, first.benchmark.close)
    : null;

  return {
    startTime: first?.portfolio.time ?? null,
    endTime: last?.portfolio.time ?? null,
    portfolioReturnPct,
    benchmarkReturnPct,
    excessReturnPct: portfolioReturnPct === null || benchmarkReturnPct === null
      ? null
      : portfolioReturnPct - benchmarkReturnPct,
    observations: shared.length,
  };
}
