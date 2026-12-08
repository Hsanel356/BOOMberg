import { useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { analyzePortfolio, stressPortfolio } from '../analytics/index'
import { direction, money, number, percent } from '../format'
import type { Holding, Portfolio as PortfolioData, Quote } from '../types'
import { Empty, Notice, PageHeader, SourceTag } from '../components/Common'

const scenarios = [
  { name: 'Equity sell-off', shocks: { Equity: -10, Index: -10, 'Fixed Income': 2, Commodity: -3, FX: -1, Crypto: -16 } },
  { name: 'Rates rise', shocks: { Equity: -4, Index: -4, 'Fixed Income': -7, Commodity: -2, FX: 1, Crypto: -7 } },
  { name: 'Risk-on rotation', shocks: { Equity: 6, Index: 6, 'Fixed Income': -2, Commodity: 3, FX: 1, Crypto: 12 } },
]

export function PortfolioScreen({ portfolio, quotes, onCash, onHolding, onRemove }: {
  portfolio: PortfolioData
  quotes: Quote[]
  onCash: (cash: number) => void
  onHolding: (holding: Holding) => void
  onRemove: (symbol: string) => void
}) {
  const [symbol, setSymbol] = useState('')
  const [quantity, setQuantity] = useState('')
  const [cost, setCost] = useState('')
  const [cash, setCash] = useState(String(portfolio.cash))
  const [formError, setFormError] = useState('')
  const available = quotes.filter((quote) => quote.currency === 'USD')
  const quoteMap = new Map(available.map((quote) => [quote.symbol, quote]))
  const positions = portfolio.holdings.flatMap((holding) => {
    const quote = quoteMap.get(holding.symbol)
    if (!quote) return []
    return [{ ...holding, assetClass: quote.assetClass, marketPrice: quote.price }]
  })
  const result = analyzePortfolio(positions, portfolio.cash)
  const scenarioResults = stressPortfolio(positions, scenarios, portfolio.cash)
  const missing = portfolio.holdings.filter((holding) => !quoteMap.has(holding.symbol)).map((holding) => holding.symbol)
  const canEvaluate = !missing.length

  function saveHolding(event: FormEvent) {
    event.preventDefault()
    if (!quoteMap.has(symbol) || !quantity.trim() || !cost.trim()) return
    if (Number(quantity) === 0) {
      setFormError('Enter a nonzero quantity.')
      return
    }
    onHolding({ symbol, quantity: Number(quantity), costBasis: Number(cost) })
    setFormError('')
    setSymbol('')
    setQuantity('')
    setCost('')
  }

  function saveCash(event: FormEvent) {
    event.preventDefault()
    if (cash.trim()) onCash(Number(cash))
  }

  const stats = [
    { label: 'Portfolio value', value: result.totalValue },
    { label: 'Market value', value: result.marketValue },
    { label: 'Cash balance', value: result.cash },
    { label: 'Unrealized P&L', value: result.unrealizedPnl, tint: direction(result.unrealizedPnl) },
  ]

  return <>
    <PageHeader title="Portfolio" description="Track positions, exposure, and the impact of hypothetical market moves.">
      <span className="asset-tag">Base currency · USD</span>
    </PageHeader>
    <div className="stack">
      {!canEvaluate && <Notice message={`Waiting for an eligible USD quote for ${missing.join(', ')}. Portfolio totals are unavailable.`} />}
      <div className="quote-cards">
        {stats.map((stat) => <div key={stat.label} className="quote-card stat-card">
          <span>{stat.label}</span><strong className={stat.tint}>{canEvaluate || stat.label === 'Cash balance' ? money(stat.value) : '—'}</strong>
        </div>)}
      </div>
      <section className="panel">
        <div className="panel-heading"><h2>Positions</h2><span className="muted">{portfolio.holdings.length} holdings</span></div>
        <form className="filters position-form" onSubmit={saveHolding}>
          <label className="select-field"><span>USD-quoted instrument</span><select required value={symbol} onChange={(event) => {
            const ticker = event.target.value
            const existing = portfolio.holdings.find((holding) => holding.symbol === ticker)
            setSymbol(ticker)
            setQuantity(existing ? String(existing.quantity) : '')
            setCost(existing ? String(existing.costBasis) : '')
          }}>
            <option value="">Select an instrument</option>
            {available.map((item) => <option value={item.symbol} key={item.symbol}>{item.symbol} · {item.name}</option>)}
          </select></label>
          <label className="select-field"><span>Quantity</span><input type="number" step="any" min="-1000000000000" max="1000000000000"
            required value={quantity} onChange={(event) => { setFormError(''); setQuantity(event.target.value) }} /></label>
          <label className="select-field"><span>Cost per unit</span><input type="number" step="any" min="0" max="1000000000000" required
            value={cost} onChange={(event) => setCost(event.target.value)} /></label>
          <button className="button primary" type="submit"><Plus size={16} />{portfolio.holdings.some((item) => item.symbol === symbol) ? 'Update position' : 'Add position'}</button>
        </form>
        {formError && <Notice message={formError} />}
        <div className="table-scroll"><table>
          <thead><tr><th>Symbol</th><th>Asset class</th><th className="numeric">Quantity</th><th className="numeric">Cost per unit</th>
            <th className="numeric">Value</th><th className="numeric">P&L</th><th>Quote source</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{portfolio.holdings.map((holding) => {
            const position = result.holdings.find((item) => item.symbol === holding.symbol)
            const quote = quoteMap.get(holding.symbol)
            return <tr key={holding.symbol}>
              <th scope="row">{holding.symbol}</th><td>{quote?.assetClass ?? '—'}</td>
              <td className="numeric">{number(holding.quantity, Number.isInteger(holding.quantity) ? 0 : 4)}</td>
              <td className="numeric">{money(holding.costBasis)}</td><td className="numeric">{position ? money(position.marketValue) : '—'}</td>
              <td className={`numeric ${position ? direction(position.unrealizedPnl) : ''}`}>{position ? money(position.unrealizedPnl) : '—'}</td>
              <td>{quote && <SourceTag mode={quote.mode} timing={quote.timing} />}</td>
              <td><div className="row-actions">
                <button className="icon-btn" type="button" aria-label={`Edit ${holding.symbol}`} onClick={() => {
                  setSymbol(holding.symbol); setQuantity(String(holding.quantity)); setCost(String(holding.costBasis))
                }} disabled={!quote}><Pencil size={14} /></button>
                <button className="icon-btn" type="button" aria-label={`Remove ${holding.symbol}`} onClick={() => onRemove(holding.symbol)}><Trash2 size={14} /></button>
              </div></td>
            </tr>
          })}</tbody>
        </table></div>
        {!portfolio.holdings.length && <Empty text="Add a position to see its portfolio exposure." />}
        <form className="filters cash-form" onSubmit={saveCash}>
          <label className="select-field"><span>Cash balance (USD)</span>
            <input type="number" step="0.01" min="-1000000000000000" max="1000000000000000" required value={cash} onChange={(event) => setCash(event.target.value)} />
          </label>
          <button className="button" type="submit">Update cash</button>
        </form>
      </section>
      <div className="equal-grid">
        <section className="panel"><div className="panel-heading"><h2>Asset exposure</h2></div>
          {canEvaluate ? <div className="exposure-list">
            {[...result.exposures, { assetClass: 'Cash', marketValue: result.cash, weightPct: result.cashWeightPct }]
              .map((item) => <div key={item.assetClass} className="exposure-row">
                <div><strong>{item.assetClass}</strong><span>{item.weightPct === null ? '—' : `${number(item.weightPct, 1)}%`}</span></div>
                <div className="progress-track"><div style={{ width: `${Math.min(100, Math.abs(item.weightPct ?? 0))}%` }}
                  className={item.marketValue < 0 ? 'bar-negative' : ''} /></div>
              </div>)}
          </div> : <Empty text="Exposure requires quotes for every position." />}
        </section>
        <section className="panel"><div className="panel-heading"><h2>Scenario test</h2><span className="muted">Hypothetical shocks</span></div>
          {canEvaluate ? <div className="table-scroll"><table>
            <thead><tr><th>Scenario</th><th className="numeric">Impact</th><th className="numeric">Return</th></tr></thead>
            <tbody>{scenarioResults.map((item) => <tr key={item.name}>
              <th scope="row">{item.name}</th><td className={`numeric ${direction(item.pnl)}`}>{money(item.pnl)}</td>
              <td className="numeric">{item.pnlPct === null ? '—' : percent(item.pnlPct)}</td>
            </tr>)}</tbody>
          </table></div> : <Empty text="Scenario tests require quotes for every position." />}
          <details className="panel-foot scenario-details"><summary>Scenario assumptions</summary>
            {scenarios.map((scenario) => <p key={scenario.name}><strong>{scenario.name}</strong> · {Object.entries(scenario.shocks).map(([asset, shock]) => `${asset} ${percent(shock, 0)}`).join(', ')}</p>)}
          </details>
        </section>
      </div>
    </div>
  </>
}
