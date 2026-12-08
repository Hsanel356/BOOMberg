import { useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Bitcoin, CandlestickChart, Coins, Search, Star } from 'lucide-react'
import { useApi } from '../api'
import { clock, date, direction, number, signed } from '../format'
import type { Article, AssetClass, CompanyResearch, Envelope, Quote } from '../types'
import { Change, Empty, Notice, PageHeader, SourceTag } from '../components/Common'
import { InstrumentPanel } from '../components/InstrumentPanel'

interface MarketProps {
  market?: Envelope<Quote[]>
  symbol: string
  revision: number
  watchlist: string[]
  onSelect: (symbol: string, openSecurity?: boolean) => void
  onTrack: (symbol: string) => void
  onScreener: () => void
  onNews: () => void
}

const cards = [
  { symbol: 'SPY', title: 'S&P 500', caption: 'SPY ETF', icon: BarChart3, accent: 'teal' },
  { symbol: 'QQQ', title: 'Nasdaq 100', caption: 'QQQ ETF', icon: CandlestickChart, accent: 'violet' },
  { symbol: 'EURUSD', title: 'EUR / USD', caption: 'FX', icon: Coins, accent: 'blue' },
  { symbol: 'BTCUSD', title: 'Bitcoin', caption: 'BTC / USD', icon: Bitcoin, accent: 'amber' },
]

export function Overview({ market, symbol, revision, watchlist, onSelect, onTrack, onScreener, onNews }: MarketProps) {
  const quotes = market?.data ?? []
  const recent = useApi<Article[]>('/api/news', revision)
  const selected = quotes.find((quote) => quote.symbol === symbol)

  return <>
    <PageHeader title="Market overview" description="Follow market moves, chart instruments, and track your watchlist.">
      {market && <span className="muted observed">As of {date(market.asOf)} · {clock(market.asOf)} UTC</span>}
      {market && <span className="mobile-source"><SourceTag mode={market.mode} timing={market.timing} /></span>}
    </PageHeader>
    <div className="quote-cards">
      {cards.map(({ symbol: ticker, title, caption, icon: Icon, accent }) => {
        const quote = quotes.find((item) => item.symbol === ticker)
        const Movement = quote && quote.changePercent < 0 ? ArrowDownRight : ArrowUpRight
        return <button type="button" className={`quote-card ${accent}`} key={ticker} onClick={() => onSelect(ticker)} disabled={!quote}>
          <div className="quote-card-head"><span className="quote-icon"><Icon size={17} /></span>
            <span>{title}<small title={quote?.source}>{caption}
              {market?.mode === 'mixed' && quote && (quote.mode === 'demo' ? ' · Demo' : ' · External')}</small></span></div>
          <div className="quote-card-value"><strong>{quote ? number(quote.price, ticker === 'EURUSD' ? 4 : 2) : '—'}</strong>
            {quote && <span className={`card-change ${direction(quote.changePercent)}`}><Movement size={13} /><Change value={quote.changePercent} /></span>}</div>
        </button>
      })}
    </div>
    <div className="overview-grid">
      <InstrumentPanel key={symbol} quote={selected} symbol={symbol} revision={revision}
        tracked={watchlist.includes(symbol)} onTrack={onTrack} />
      <div className="overview-side">
        <section className="panel">
          <div className="panel-heading"><h2>Watchlist</h2><button className="text-button" onClick={onScreener}>Browse <ArrowRight size={14} /></button></div>
          <div className="watch-list" role="list">
            {watchlist.map((ticker) => quotes.find((quote) => quote.symbol === ticker)).filter((quote) => quote !== undefined)
              .map((quote) => <button type="button" key={quote.symbol} className={`watch-row ${quote.symbol === symbol ? 'active-row' : ''}`}
                onClick={() => onSelect(quote.symbol)} aria-pressed={quote.symbol === symbol}>
                <span className="watch-logo" aria-hidden="true">{quote.symbol.slice(0, 1)}</span>
                <span className="watch-symbol"><strong>{quote.symbol}</strong><small title={quote.source}>
                  {market?.mode === 'mixed' && (quote.mode === 'demo' ? 'Demo · ' : 'External · ')}{quote.name}</small></span>
                <span className="watch-price">{number(quote.price, quote.assetClass === 'FX' ? 4 : 2)}</span>
                <Change value={quote.changePercent} />
              </button>)}
            {!watchlist.length && <Empty text="Star a symbol to add it to your watchlist." />}
            {watchlist.length > 0 && !quotes.length && <Empty text="Waiting for market data…" loading />}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><h2>Market headlines</h2><button className="text-button" onClick={onNews}>All news <ArrowRight size={14} /></button></div>
          {recent.error && <Notice message={recent.error} />}
          {recent.value && <div className="news-items">
            {recent.value.data.slice(0, 3).map((article) => <NewsItem key={article.id} article={article} compact />)}
            {!recent.value.data.length && <Empty text="No headlines available." />}
          </div>}
          {recent.loading && <Empty text="Loading headlines…" loading />}
        </section>
      </div>
    </div>
  </>
}

export function Security({ market, symbol, revision, watchlist, onTrack }: MarketProps) {
  const parameters = new URLSearchParams({ symbol })
  const individual = useApi<Quote>(`/api/quote?${parameters}`, revision)
  const quote = individual.value?.data ?? market?.data.find((item) => item.symbol === symbol)
  const headlines = useApi<Article[]>(`/api/news?${parameters}`, revision)
  return <>
    <PageHeader title="Security analysis" description={quote ? quote.name : symbol}>
      {quote && <SourceTag mode={quote.mode} timing={quote.timing} />}
    </PageHeader>
    <div className="stack">
      {individual.error && <Notice message={individual.error} />}
      {individual.value?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
      <InstrumentPanel key={symbol} quote={quote} symbol={symbol} revision={revision} tracked={watchlist.includes(symbol)}
        onTrack={onTrack} expanded />
      {quote?.assetClass === 'Equity' && <Research symbol={symbol} revision={revision} />}
      <section className="panel">
        <div className="panel-heading"><h2>{symbol} headlines</h2></div>
        {headlines.error && <Notice message={headlines.error} />}
        {headlines.loading && <Empty text="Loading headlines…" loading />}
        {headlines.value && <div className="news-items">
          {headlines.value.data.slice(0, 5).map((article) => <NewsItem key={article.id} article={article} />)}
          {!headlines.value.data.length && <Empty text="No headlines for this symbol." />}
        </div>}
      </section>
    </div>
  </>
}

function Research({ symbol, revision }: { symbol: string; revision: number }) {
  const { value, loading, error } = useApi<CompanyResearch>(`/api/research?${new URLSearchParams({ symbol })}`, revision)
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
  return <section className="panel" aria-label="Company research">
    <div className="panel-heading"><h2>Company research</h2>{value && <SourceTag mode={value.mode} timing={value.timing} />}</div>
    {error && <Notice message={error} />}
    {loading && <Empty text="Loading company research…" loading />}
    {value?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
    {value && <>
      <div className="panel-heading"><h2>Annual financials</h2><span className="muted">{value.source}</span></div>
      {value.data.facts.length > 0 ? <div className="table-scroll"><table>
        <thead><tr><th>Metric</th><th className="numeric">Reported value</th><th>Period end</th><th>Source filing</th></tr></thead>
        <tbody>{value.data.facts.map((fact) => <tr key={fact.id}>
          <th scope="row">{fact.label}{fact.tag && <small className="table-sublabel">{fact.tag}</small>}</th>
          <td className="numeric" title={number(fact.value)}>{compact.format(fact.value)} {fact.unit}</td>
          <td>{date(fact.periodEnd)}</td><td>{fact.url && /^https?:\/\//i.test(fact.url)
            ? <a className="text-button" href={fact.url} target="_blank" rel="noreferrer">{fact.form} · {date(fact.filedAt)} <ArrowUpRight size={13} /></a>
            : `${fact.form} · ${date(fact.filedAt)}`}</td>
        </tr>)}</tbody>
      </table></div> : <Empty text="No comparable annual facts are available." />}
      <div className="panel-heading filing-header"><h2>Recent filings</h2>{value.data.cik && <span className="muted">CIK {value.data.cik}</span>}</div>
      {value.data.filings.length > 0 ? <div className="table-scroll"><table>
        <thead><tr><th>Form</th><th>Filing</th><th>Filed</th></tr></thead>
        <tbody>{value.data.filings.map((filing) => <tr key={filing.accession}>
          <th scope="row"><span className="asset-tag">{filing.form}</span></th>
          <td>{filing.url && /^https?:\/\//i.test(filing.url)
            ? <a className="text-button" href={filing.url} target="_blank" rel="noreferrer">{filing.title} <ArrowUpRight size={13} /></a>
            : filing.title}</td>
          <td>{date(filing.filedAt)}</td>
        </tr>)}</tbody>
      </table></div> : <Empty text="No recent filings are available." />}
    </>}
  </section>
}

export function Screener({ market, watchlist, onSelect, onTrack }: MarketProps) {
  const [query, setQuery] = useState('')
  const [asset, setAsset] = useState<AssetClass | 'All'>('All')
  const [sort, setSort] = useState({ column: 'symbol' as 'symbol' | 'price' | 'changePercent', ascending: true })
  const quotes = market?.data ?? []
  const assets = [...new Set(quotes.map((quote) => quote.assetClass))].sort()
  const term = query.trim().toLowerCase()
  const visible = quotes.filter((quote) => (asset === 'All' || quote.assetClass === asset) &&
    `${quote.symbol} ${quote.name}`.toLowerCase().includes(term)).sort((first, second) => {
    const column = sort.column
    const comparison = column === 'symbol' ? first.symbol.localeCompare(second.symbol) : first[column] - second[column]
    return sort.ascending ? comparison : -comparison
  })

  function sortBy(column: typeof sort.column) {
    setSort((old) => ({ column, ascending: old.column === column ? !old.ascending : column === 'symbol' }))
  }

  function sortState(column: typeof sort.column) {
    return sort.column === column ? (sort.ascending ? 'ascending' : 'descending') : undefined
  }

  return <>
    <PageHeader title="Market screener" description="Search the supported universe and filter by asset class." />
    <section className="panel">
      <div className="filters">
        <label className="search-field"><Search size={16} /><input placeholder="Search instruments" aria-label="Search instruments" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="select-field"><span>Asset class</span><select value={asset} onChange={(event) => setAsset(event.target.value as AssetClass | 'All')}>
          <option value="All">All assets</option>{assets.map((item) => <option key={item}>{item}</option>)}
        </select></label>
        <span className="muted push">{visible.length} of {quotes.length} instruments</span>
      </div>
      <div className="table-scroll"><table>
        <thead><tr>
          <th aria-sort={sortState('symbol')}><button onClick={() => sortBy('symbol')}>Symbol</button></th><th>Instrument</th><th>Asset class</th>
          <th className="numeric" aria-sort={sortState('price')}><button onClick={() => sortBy('price')}>Price</button></th>
          <th className="numeric" aria-sort={sortState('changePercent')}><button onClick={() => sortBy('changePercent')}>Change %</button></th>
          <th>Source</th><th><span className="sr-only">Watchlist</span></th>
        </tr></thead>
        <tbody>
          {visible.map((quote) => <tr key={quote.symbol}>
            <th scope="row"><button className="text-button symbol-link" onClick={() => onSelect(quote.symbol, true)}>{quote.symbol}</button></th>
            <td>{quote.name}</td><td><span className="asset-tag">{quote.assetClass}</span></td>
            <td className="numeric"><strong>{number(quote.price, quote.assetClass === 'FX' ? 4 : 2)}</strong> <small>{quote.currency}</small></td>
            <td className="numeric"><Change value={quote.changePercent} /></td>
            <td><SourceTag mode={quote.mode} timing={quote.timing} /></td>
            <td><button className={`icon-btn track ${watchlist.includes(quote.symbol) ? 'tracked' : ''}`}
              aria-pressed={watchlist.includes(quote.symbol)} aria-label={`Toggle watchlist for ${quote.symbol}`}
              onClick={() => onTrack(quote.symbol)}><Star size={15} /></button></td>
          </tr>)}
        </tbody>
      </table></div>
      {!visible.length && <Empty text={market ? 'No instruments match your filters.' : 'Waiting for market data…'} loading={!market} />}
    </section>
  </>
}

export function NewsItem({ article, compact = false }: { article: Article; compact?: boolean }) {
  const url = article.url && /^https?:\/\//i.test(article.url) ? article.url : null
  return <article className={`news-item ${compact ? 'compact' : ''}`}>
    <div className="news-meta"><span>{article.source}</span><time dateTime={article.publishedAt}>{date(article.publishedAt)}</time></div>
    <h3>{url ? <a href={url} target="_blank" rel="noreferrer">{article.title} <ArrowUpRight size={13} /></a> : article.title}</h3>
    {!compact && article.summary && <p>{article.summary}</p>}
    {!compact && article.symbols.length > 0 && <div className="news-tags">{article.symbols.map((symbol) => <span className="asset-tag" key={symbol}>{symbol}</span>)}</div>}
  </article>
}
