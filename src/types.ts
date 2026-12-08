export type Mode = 'demo' | 'live' | 'mixed'
export type Timing = 'synthetic' | 'historical' | 'reference' | 'snapshot' | 'published' | 'mixed'
export type AssetClass = 'Equity' | 'Index' | 'Fixed Income' | 'FX' | 'Commodity' | 'Crypto'
export const ranges = ['1D', '1W', '1M', '3M', '1Y'] as const
export type Range = (typeof ranges)[number]

export interface Envelope<T> {
  data: T
  source: string
  mode: Mode
  asOf: string
  warnings: string[]
  timing?: Timing
}

export interface Quote {
  symbol: string
  name: string
  assetClass: AssetClass
  price: number
  change: number
  changePercent: number
  currency: string
  source: string
  mode: Exclude<Mode, 'mixed'>
  asOf: string
  timing?: Timing
}

export interface Bar {
  time: string
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export interface History {
  symbol: string
  range: Range
  points: Bar[]
}

export interface Article {
  id: string
  title: string
  summary: string
  source: string
  url: string | null
  publishedAt: string
  symbols: string[]
  mode?: Exclude<Mode, 'mixed'>
}

export interface EconomicObservation {
  id: string
  title: string
  region: string
  unit: string
  value: number
  previous: number | null
  observedAt: string
  source: string
  mode: Exclude<Mode, 'mixed'>
  timing?: Timing
}

export interface Provider {
  id: string
  name: string
  description: string
  enabled: boolean
  needsKey: boolean
  capabilities: string[]
  documentation: string
}

export interface CompanyResearch {
  symbol: string
  name: string
  cik: string | null
  filings: {
    accession: string
    form: string
    filedAt: string
    reportDate: string | null
    title: string
    url: string | null
  }[]
  facts: {
    id: string
    label: string
    taxonomy: string | null
    tag: string | null
    unit: string
    value: number
    periodStart: string | null
    periodEnd: string
    filedAt: string
    form: string
    accession: string | null
    url: string | null
  }[]
}

export interface Holding {
  symbol: string
  quantity: number
  costBasis: number
}

export interface Portfolio {
  cash: number
  holdings: Holding[]
}

export interface PriceAlert {
  id: string
  symbol: string
  direction: 'above' | 'below'
  price: number
}
