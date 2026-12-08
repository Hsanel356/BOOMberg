export interface PortfolioPosition {
  symbol: string;
  assetClass: string;
  /** Positive for a long position, negative for a short position. */
  quantity: number;
  /** Per-unit acquisition price in the portfolio's base currency. */
  costBasis: number;
  /** Per-unit market price in the portfolio's base currency. */
  marketPrice: number;
}

export interface PortfolioHolding extends PortfolioPosition {
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number | null;
  weightPct: number | null;
}

export interface PortfolioAnalysis {
  totalValue: number;
  marketValue: number;
  /** Signed sum of quantity × per-unit acquisition price. */
  costBasis: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number | null;
  cash: number;
  cashWeightPct: number | null;
  holdings: PortfolioHolding[];
  exposures: Array<{ assetClass: string; marketValue: number; weightPct: number | null }>;
}

export interface StressScenario {
  name: string;
  /** Exact asset class names mapped to price shocks in percentage points. */
  shocks: Readonly<Record<string, number>>;
}

export interface StressResult {
  name: string;
  pnl: number;
  pnlPct: number | null;
  shockedValue: number;
}

function finiteAmount(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Portfolio amounts must be finite.');
  return value === 0 ? 0 : value;
}

function percent(amount: number, positiveTotal: number): number | null {
  return positiveTotal > 0 ? finiteAmount((amount / positiveTotal) * 100) : null;
}

function validatePosition(position: PortfolioPosition): void {
  if (!position.symbol.trim() || !position.assetClass.trim()) {
    throw new RangeError('Every position requires a symbol and asset class.');
  }
  finiteAmount(position.quantity);
  if (finiteAmount(position.costBasis) < 0 || finiteAmount(position.marketPrice) < 0) {
    throw new RangeError('Cost basis and market price must be nonnegative.');
  }
}

/** Values holdings in one base currency. Total P/L percent uses gross acquisition cost. */
export function analyzePortfolio(positions: readonly PortfolioPosition[], cash = 0): PortfolioAnalysis {
  finiteAmount(cash);
  const byAssetClass = new Map<string, number>();
  let marketValue = 0;
  let costBasis = 0;
  let grossCostBasis = 0;
  let unrealizedPnl = 0;

  const positionsWithValues = positions.map((position) => {
    validatePosition(position);
    const value = finiteAmount(position.quantity * position.marketPrice);
    const openingCost = finiteAmount(position.quantity * position.costBasis);
    const pnl = finiteAmount(position.quantity * (position.marketPrice - position.costBasis));
    const absoluteCost = Math.abs(openingCost);

    marketValue += value;
    costBasis += openingCost;
    grossCostBasis += absoluteCost;
    unrealizedPnl += pnl;
    byAssetClass.set(position.assetClass, finiteAmount((byAssetClass.get(position.assetClass) ?? 0) + value));

    return { ...position, marketValue: value, unrealizedPnl: pnl, unrealizedPnlPct: percent(pnl, absoluteCost) };
  });

  const totalValue = finiteAmount(marketValue + cash);
  const holdings = positionsWithValues.map((holding) => ({
    ...holding,
    weightPct: percent(holding.marketValue, totalValue),
  }));
  const exposures = Array.from(byAssetClass, ([assetClass, value]) => ({
    assetClass,
    marketValue: value,
    weightPct: percent(value, totalValue),
  }));

  return {
    totalValue,
    marketValue: finiteAmount(marketValue),
    costBasis: finiteAmount(costBasis),
    unrealizedPnl: finiteAmount(unrealizedPnl),
    unrealizedPnlPct: percent(unrealizedPnl, finiteAmount(grossCostBasis)),
    cash,
    cashWeightPct: percent(cash, totalValue),
    holdings,
    exposures,
  };
}

/** Applies one mark-to-market price shock per asset class, with constant cash. */
export function stressPortfolio(
  positions: readonly PortfolioPosition[],
  scenarios: readonly StressScenario[],
  cash = 0,
): StressResult[] {
  const { exposures, totalValue } = analyzePortfolio(positions, cash);

  return scenarios.map(({ name, shocks }) => {
    if (!name.trim()) throw new RangeError('Scenarios must have a name.');
    if (Object.values(shocks).some((shock) => !Number.isFinite(shock) || shock < -100)) {
      throw new RangeError('Scenario shocks must be finite percentages at or above -100.');
    }

    let pnl = 0;
    for (const exposure of exposures) {
      if (Object.hasOwn(shocks, exposure.assetClass)) {
        pnl += exposure.marketValue * (shocks[exposure.assetClass] / 100);
      }
    }

    return {
      name,
      pnl: finiteAmount(pnl),
      pnlPct: percent(pnl, totalValue),
      shockedValue: finiteAmount(totalValue + pnl),
    };
  });
}
