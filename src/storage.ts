import { useEffect, useState } from 'react'
import type { Holding, Portfolio, PriceAlert } from './types'

const defaultPortfolio: Portfolio = {
  cash: 7_500,
  holdings: [
    { symbol: 'AAPL', quantity: 25, costBasis: 202.56 },
    { symbol: 'SPY', quantity: 28, costBasis: 552.4 },
    { symbol: 'GLD', quantity: 12, costBasis: 225.18 },
    { symbol: 'TLT', quantity: 30, costBasis: 91.14 },
  ],
}

const defaultWatchlist = ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'BTCUSD', 'EURUSD']
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function isHolding(value: unknown): value is Holding {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<Holding>
  return typeof item.symbol === 'string' && isNumber(item.quantity) && item.quantity !== 0 &&
    isNumber(item.costBasis) && item.costBasis >= 0
}

function isAlert(value: unknown): value is PriceAlert {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<PriceAlert>
  return typeof item.id === 'string' && typeof item.symbol === 'string' &&
    (item.direction === 'above' || item.direction === 'below') && isNumber(item.price) && item.price > 0
}

function useLocal<T>(key: string, fallback: T, isValid: (value: unknown) => value is T) {
  const [value, setValue] = useState(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
      return isValid(saved) ? saved : fallback
    } catch {
      return fallback
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // The workspace remains usable in memory if persistence is unavailable.
    }
  }, [key, value])
  return [value, setValue] as const
}

export const useWatchlist = () => useLocal('boomberg.watchlist.v1', defaultWatchlist,
  (value): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string'))

export const useAlerts = () => useLocal<PriceAlert[]>('boomberg.alerts.v1', [],
  (value): value is PriceAlert[] => Array.isArray(value) && value.every(isAlert))

export const usePortfolio = () => useLocal('boomberg.portfolio.v1', defaultPortfolio,
  (value): value is Portfolio => {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Partial<Portfolio>
    return isNumber(candidate.cash) && Array.isArray(candidate.holdings) && candidate.holdings.every(isHolding)
  })
