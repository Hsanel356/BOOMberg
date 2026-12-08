import { useState } from 'react'
import { ArrowDownToLine, ChartCandlestick, ChartNoAxesCombined, Star } from 'lucide-react'
import { historyUrl, useApi } from '../api'
import { analyzeSecurity } from '../analytics/index'
import { date, money, number, percent, signed } from '../format'
import { ranges } from '../types'
import type { History, Quote, Range } from '../types'
import { Change, Empty, Notice, SourceTag } from './Common'
import { MarketChart } from './MarketChart'

interface Props {
  quote?: Quote
  symbol: string
  revision: number
  tracked: boolean
  onTrack: (symbol: string) => void
  expanded?: boolean
}

export function InstrumentPanel({ quote, symbol, revision, tracked, onTrack, expanded = false }: Props) {
  const [range, setRange] = useState<Range>('1M')
  const [variant, setVariant] = useState<'candles' | 'line'>('candles')
  const { value: history, loading, error } = useApi<History>(historyUrl(symbol, range), revision)
  const points = history?.data.points
  const nonEmpty = !!points?.length
  const precision = quote?.assetClass === 'FX' ? 4 : 2
  const showVolume = points?.some((point) => point.volume !== undefined) ?? false
  const intraday = points?.slice(1).some((point, index) => Date.parse(point.time) - Date.parse(points[index].time) < 86_400_000) ?? false
  const isReferenceRate = history?.timing === 'reference'
  const chartVariant = isReferenceRate ? 'line' : variant
  const stats = nonEmpty ? analyzeSecurity(points) : undefined
  const latest = points?.at(-1)
  const movingAverage = stats?.movingAverage.at(-1)?.value

  return <>
    <section className={`panel instrument ${expanded ? 'instrument-expanded' : ''}`} aria-label={`${symbol} price chart`}>
      <div className="instrument-header">
        <div>
          <div className="instrument-name"><h2>{symbol}</h2>{quote && <span className="asset-tag">{quote.assetClass}</span>}</div>
          <p>{quote?.name ?? 'Price history'}</p>
        </div>
        <button type="button" className={`icon-btn track ${tracked ? 'tracked' : ''}`} aria-pressed={tracked}
          aria-label={tracked ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`} onClick={() => onTrack(symbol)} disabled={!quote}>
          <Star size={18} />
        </button>
      </div>
      <div className="price-title">
        <strong>{quote ? (quote.assetClass === 'FX' ? number(quote.price, precision) : money(quote.price, quote.currency)) : '—'}</strong>
        {quote && <><Change value={quote.changePercent} pill /><span className="price-sub">{signed(quote.change, precision)} {quote.currency}</span>
          <span title={`${quote.source} · ${date(quote.asOf)}`}><SourceTag mode={quote.mode} timing={quote.timing} /></span></>}
      </div>
      <div className="chart-toolbar">
        <div className="segments" aria-label="Chart range">
          {ranges.map((item) => <button key={item} type="button" aria-pressed={range === item} onClick={() => setRange(item)}>{item}</button>)}
        </div>
        <div className="chart-actions">
          <button type="button" className="icon-btn" aria-label="Candlestick chart" title="Candlestick chart"
            aria-pressed={chartVariant === 'candles'} disabled={isReferenceRate} onClick={() => setVariant('candles')}><ChartCandlestick size={16} /></button>
          <button type="button" className="icon-btn" aria-label="Area chart" title="Area chart"
            aria-pressed={chartVariant === 'line'} onClick={() => setVariant('line')}><ChartNoAxesCombined size={16} /></button>
          {nonEmpty && <a className="icon-btn" aria-label="Download historical data as CSV" title="Download historical data as CSV"
            href={historyUrl(symbol, range, true)} download={`boomberg-${symbol}-${range}.csv`}><ArrowDownToLine size={16} /></a>}
        </div>
      </div>
      {error && <Notice message={error} />}
      {nonEmpty ? <MarketChart bars={points} variant={chartVariant} precision={precision} intraday={intraday} showVolume={showVolume} />
        : <div className="chart-placeholder"><Empty loading={loading} text={loading ? 'Loading price history…' : 'No price history available.'} /></div>}
      <div className="panel-foot chart-foot">
        {history && <><SourceTag mode={history.mode} timing={history.timing} /><span>{history.source}</span></>}
        <span className="push">Prices in {quote?.currency ?? 'local currency'} · UTC</span>
      </div>
      {history?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
    </section>
    {expanded && <section className="panel">
      <div className="panel-heading"><h2>Price statistics</h2><span className="muted">{range} view</span></div>
      {stats && latest && points ? <div className="statistics">
        <div><span>Period return</span><strong>{stats.periodReturnPct === null ? '—' : percent(stats.periodReturnPct)}</strong></div>
        {isReferenceRate ? <>
          <div><span>Latest reference rate</span><strong>{number(latest.close, precision)}</strong></div>
          <div><span>Highest rate in range</span><strong>{number(Math.max(...points.map((point) => point.close)), precision)}</strong></div>
          <div><span>Lowest rate in range</span><strong>{number(Math.min(...points.map((point) => point.close)), precision)}</strong></div>
        </> : <>
          <div><span>Latest bar open</span><strong>{number(latest.open, precision)}</strong></div>
          <div><span>Latest bar high</span><strong>{number(latest.high, precision)}</strong></div>
          <div><span>Latest bar low</span><strong>{number(latest.low, precision)}</strong></div>
        </>}
        <div><span>20-bar average</span><strong>{movingAverage === undefined ? '—' : number(movingAverage, precision)}</strong></div>
        <div><span>Last observation</span><strong>{date(latest.time)}</strong></div>
      </div> : <Empty loading={loading} text={loading ? 'Calculating statistics…' : 'No data for this interval.'} />}
    </section>}
  </>
}
