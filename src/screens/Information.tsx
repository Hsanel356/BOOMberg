import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDownToLine, ArrowUpRight, Bell, Copy, FileSpreadsheet, Plus, Trash2 } from 'lucide-react'
import { useApi } from '../api'
import { date, direction, number, signed } from '../format'
import type { Article, EconomicObservation, PriceAlert, Provider, Quote } from '../types'
import { Empty, Notice, PageHeader, SourceTag } from '../components/Common'
import { NewsItem } from './Markets'

export function News({ quotes, revision }: { quotes: Quote[]; revision: number }) {
  const [symbol, setSymbol] = useState('')
  const { value, loading, error } = useApi<Article[]>(symbol ? `/api/news?${new URLSearchParams({ symbol })}` : '/api/news', revision)
  return <>
    <PageHeader title="Market news" description="Browse market headlines or narrow the feed to a covered instrument.">
      {value && <SourceTag mode={value.mode} timing={value.timing} />}
    </PageHeader>
    <section className="panel">
      <div className="filters">
        <label className="select-field"><span>Instrument</span><select value={symbol} onChange={(event) => setSymbol(event.target.value)}>
          <option value="">All markets</option>{quotes.map((quote) => <option value={quote.symbol} key={quote.symbol}>{quote.symbol}</option>)}
        </select></label>
        {value && <span className="muted push">{value.source}</span>}
      </div>
      {error && <Notice message={error} />}
      {value?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
      {value && <div className="news-items">{value.data.map((article) => <NewsItem key={article.id} article={article} />)}</div>}
      {loading && <Empty text="Loading headlines…" loading />}
      {value && !value.data.length && <Empty text="No matching headlines for this instrument." />}
    </section>
  </>
}

export function Economics({ revision }: { revision: number }) {
  const { value, loading, error } = useApi<EconomicObservation[]>('/api/economics', revision)
  return <>
    <PageHeader title="Economics" description="Review the latest available observations alongside their previous readings.">
      <a className="button" href="/api/economics?format=csv" download><ArrowDownToLine size={16} /> Export CSV</a>
    </PageHeader>
    <section className="panel">
      <div className="panel-heading"><h2>Economic indicators</h2>{value && <SourceTag mode={value.mode} timing={value.timing} />}</div>
      {error && <Notice message={error} />}
      {value?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
      {loading && <Empty text="Loading observations…" loading />}
      {value && <div className="table-scroll"><table>
        <thead><tr><th>Indicator</th><th>Region</th><th className="numeric">Latest</th><th className="numeric">Previous</th>
          <th className="numeric">Change</th><th>Observation date</th><th>Source</th></tr></thead>
        <tbody>{value.data.map((item) => {
          const change = item.previous === null ? null : item.value - item.previous
          return <tr key={item.id}>
            <th scope="row">{item.title}<small className="table-sublabel">{item.unit}</small></th><td>{item.region}</td>
            <td className="numeric">{number(item.value)}</td><td className="numeric">{item.previous === null ? '—' : number(item.previous)}</td>
            <td className={`numeric ${change === null ? '' : direction(change)}`}>{change === null ? '—' : signed(change)}</td>
            <td>{date(item.observedAt)}</td><td>{item.source}</td>
          </tr>
        })}</tbody>
      </table></div>}
      {value && !value.data.length && <Empty text="No indicators available." />}
    </section>
  </>
}

export function isTriggered(alert: PriceAlert, quote?: Quote) {
  if (!quote) return false
  return alert.direction === 'above' ? quote.price >= alert.price : quote.price <= alert.price
}

export function Alerts({ quotes, initialSymbol, alerts, onAdd, onRemove }: {
  quotes: Quote[]
  initialSymbol: string
  alerts: PriceAlert[]
  onAdd: (rule: PriceAlert) => void
  onRemove: (id: string) => void
}) {
  const [symbol, setSymbol] = useState(initialSymbol)
  const [side, setSide] = useState<PriceAlert['direction']>('above')
  const [target, setTarget] = useState('')
  const [message, setMessage] = useState('')

  function addAlert(event: FormEvent) {
    event.preventDefault()
    const price = Number(target)
    if (!Number.isFinite(price) || price <= 0 || !quotes.some((quote) => quote.symbol === symbol)) return
    if (alerts.some((alert) => alert.symbol === symbol && alert.direction === side && alert.price === price)) {
      setMessage('That price rule already exists.')
      return
    }
    onAdd({ id: crypto.randomUUID(), symbol, direction: side, price })
    setMessage('')
    setTarget('')
  }

  return <>
    <PageHeader title="Price alerts" description="Save price thresholds and check them against the latest loaded quotes." />
    <section className="panel">
      <div className="panel-heading"><h2><Bell size={17} /> Alert rules</h2><span className="muted">Local workspace</span></div>
      <form className="filters position-form" onSubmit={addAlert}>
        <label className="select-field"><span>Instrument</span><select required value={symbol} onChange={(event) => setSymbol(event.target.value)}>
          <option value="">Select a symbol</option>{quotes.map((quote) => <option key={quote.symbol}>{quote.symbol}</option>)}
        </select></label>
        <label className="select-field"><span>Condition</span><select value={side} onChange={(event) => setSide(event.target.value as PriceAlert['direction'])}>
          <option value="above">At or above</option><option value="below">At or below</option>
        </select></label>
        <label className="select-field"><span>Target price</span><input type="number" step="any" min="0.00000001" max="1000000000000"
          required value={target} onChange={(event) => setTarget(event.target.value)} /></label>
        <button className="button primary" type="submit"><Plus size={16} /> Create alert</button>
      </form>
      {message && <Notice message={message} />}
      {alerts.length > 0 ? <div className="table-scroll"><table>
        <thead><tr><th>Symbol</th><th>Condition</th><th className="numeric">Target</th><th className="numeric">Latest quote</th>
          <th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{alerts.map((alert) => {
          const quote = quotes.find((item) => item.symbol === alert.symbol)
          const triggered = isTriggered(alert, quote)
          return <tr key={alert.id}>
            <th scope="row">{alert.symbol}</th><td>{alert.direction === 'above' ? 'At or above' : 'At or below'}</td>
            <td className="numeric">{number(alert.price, quote?.assetClass === 'FX' ? 4 : 2)}</td>
            <td className="numeric">{quote ? `${number(quote.price, quote.assetClass === 'FX' ? 4 : 2)} ${quote.currency}` : '—'}</td>
            <td><span className={`status-tag ${triggered ? 'met' : ''}`}>{!quote ? 'Waiting for quote' : triggered ? 'Condition met' : 'Condition unmet'}</span></td>
            <td><button className="icon-btn" type="button" aria-label={`Delete ${alert.symbol} alert`} onClick={() => onRemove(alert.id)}><Trash2 size={15} /></button></td>
          </tr>
        })}</tbody>
      </table></div> : <Empty text="Create a rule to monitor an instrument’s price." />}
      <div className="panel-foot">Rules are evaluated in this workspace when quotes load or refresh.</div>
    </section>
  </>
}

const apiExamples = [
  ['/api/markets', 'Quotes for the supported universe'],
  ['/api/quote?symbol=AAPL', 'Latest available value for one instrument'],
  ['/api/history?symbol=AAPL&range=1M', 'Historical price and volume observations'],
  ['/api/news?symbol=AAPL', 'Company headline metadata'],
  ['/api/economics', 'Published or demo macro observations'],
  ['/api/research?symbol=AAPL', 'Company filings and annual financial facts'],
]

export function Integrations({ revision }: { revision: number }) {
  const { value, loading, error } = useApi<Provider[]>('/api/providers', revision)
  const [copied, setCopied] = useState('')

  async function copy(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href)
      setCopied(path)
    } catch {
      setCopied('error')
    }
  }

  return <>
    <PageHeader title="Data & integrations" description="Inspect provider configuration and connect your own tools to BOOMberg." />
    <div className="stack">
      <section className="panel">
        <div className="panel-heading"><h2>Data providers</h2></div>
        {error && <Notice message={error} />}
        {loading && <Empty text="Loading provider status…" loading />}
        {value && <div className="provider-grid">{value.data.map((provider) => {
          const docsUrl = /^https?:\/\//i.test(provider.documentation) ? provider.documentation : null
          return <article className="provider" key={provider.id}>
            <div><h3>{provider.name}</h3><span className={`status-tag ${provider.enabled ? 'met' : ''}`}>{provider.enabled ? 'Enabled' : 'Disabled'}</span></div>
            <p>{provider.description}</p>
            <div className="news-tags">{provider.capabilities.map((capability) => <span className="asset-tag" key={capability}>{capability}</span>)}</div>
            {docsUrl && <a className="text-button" href={docsUrl} target="_blank" rel="noreferrer">Provider documentation <ArrowUpRight size={14} /></a>}
          </article>
        })}</div>}
      </section>
      <div className="equal-grid">
        <section className="panel">
          <div className="panel-heading"><h2>HTTP API</h2><span className="asset-tag">JSON / CSV</span></div>
          <div className="table-scroll"><table><tbody>{apiExamples.map(([path, description]) => <tr key={path}>
            <th scope="row"><a href={path} target="_blank" rel="noreferrer"><code>{path}</code></a><small className="table-sublabel">{description}</small></th>
            <td><button className="icon-btn" type="button" aria-label={`Copy URL for ${path}`} onClick={() => void copy(path)}><Copy size={15} /></button></td>
          </tr>)}</tbody></table></div>
          {copied && <div className="panel-foot" role="status">{copied === 'error' ? 'Clipboard unavailable. Open the endpoint to copy its URL.' : 'Endpoint URL copied.'}</div>}
        </section>
        <section className="panel">
          <div className="panel-heading"><h2><FileSpreadsheet size={18} /> Excel</h2></div>
          <div className="panel-body">
            <p>Import quotes and history directly from the local API, or use the BOOMberg Excel add-in.</p>
            <a className="button" href="/api/markets?format=csv" download><ArrowDownToLine size={16} /> Download market quotes</a>
            <code className="formula">=BOOMBERG.QUOTE("AAPL","price")</code>
            <code className="formula">=BOOMBERG.HISTORY("AAPL","1M")</code>
            <p className="muted">The repository’s Excel add-in guide covers local HTTPS setup and sideloading.</p>
          </div>
        </section>
      </div>
    </div>
  </>
}
