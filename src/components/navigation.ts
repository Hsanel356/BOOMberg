import { Bell, ChartCandlestick, CircleDollarSign, Database, Globe2, LayoutGrid, ListFilter, Newspaper } from 'lucide-react'

export const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid, command: 'HOME' },
  { id: 'security', label: 'Security', icon: ChartCandlestick, command: 'CHART' },
  { id: 'screener', label: 'Screener', icon: ListFilter, command: 'SCREEN' },
  { id: 'portfolio', label: 'Portfolio', icon: CircleDollarSign, command: 'PORTFOLIO' },
  { id: 'news', label: 'News', icon: Newspaper, command: 'NEWS' },
  { id: 'economics', label: 'Economics', icon: Globe2, command: 'ECON' },
  { id: 'alerts', label: 'Alerts', icon: Bell, command: 'ALERTS' },
  { id: 'integrations', label: 'Integrations', icon: Database, command: 'DATA' },
] as const

export type Page = (typeof navigation)[number]['id']
