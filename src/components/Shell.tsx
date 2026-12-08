import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Activity, ArrowRight, Command, Menu, RefreshCw, Search, X } from 'lucide-react'
import { clock, direction, number, percent } from '../format'
import { modeLabel } from '../api'
import type { Envelope, Quote } from '../types'
import { navigation } from './navigation'
import type { Page } from './navigation'

interface Props {
  page: Page
  market?: Envelope<Quote[]>
  triggerCount: number
  onNavigate: (page: Page) => void
  onSymbol: (symbol: string) => void
  onRefresh: () => void
  children: ReactNode
}

const bellwethers = ['SPY', 'QQQ', 'DIA', 'EURUSD', 'BTCUSD', 'GLD']

export function Shell({ page, market, triggerCount, onNavigate, onSymbol, onRefresh, children }: Props) {
  const [query, setQuery] = useState('')
  const [isOpen, setOpen] = useState(false)
  const [isMenuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState(0)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      const element = event.target as HTMLElement
      const isEditing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !isEditing)) {
        event.preventDefault()
        search.current?.focus()
      }
    }
    document.addEventListener('keydown', openSearch)
    return () => document.removeEventListener('keydown', openSearch)
  }, [])

  const term = query.trim().toLowerCase()
  const symbolMatches = market?.data.filter((quote) => term && `${quote.symbol} ${quote.name}`.toLowerCase().includes(term))
    .sort((a, b) => Number(b.symbol.toLowerCase() === term) - Number(a.symbol.toLowerCase() === term)).slice(0, 6) ?? []
  const pageMatches = navigation.filter((entry) => `${entry.label} ${entry.command}`.toLowerCase().includes(term))
    .slice(0, term ? 4 : 6)
  const matches = [
    ...symbolMatches.map((quote) => ({ id: quote.symbol, label: quote.name, kind: quote.assetClass, run: () => onSymbol(quote.symbol) })),
    ...pageMatches.map((entry) => ({ id: entry.command, label: entry.label, kind: 'Workspace', run: () => onNavigate(entry.id) })),
  ]

  function choose(index: number) {
    if (!matches[index]) return
    matches[index].run()
    setOpen(false)
    setQuery('')
    setActive(0)
    search.current?.blur()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    choose(active)
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button type="button" className="icon-btn mobile-menu" aria-label="Toggle navigation" aria-expanded={isMenuOpen}
          onClick={() => setMenuOpen(!isMenuOpen)}>{isMenuOpen ? <X size={20} /> : <Menu size={20} />}</button>
        <button className="wordmark" onClick={() => onNavigate('overview')} aria-label="BOOMberg home">
          <span className="brand-icon"><Activity size={21} strokeWidth={2.7} /></span>
          <span>BOOM<span>berg</span></span>
        </button>
        <form className="command-box" onSubmit={submit}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
          <Search size={16} aria-hidden="true" />
          <input ref={search} aria-label="Find a symbol or workspace" placeholder="Find a symbol or workspace…"
            autoComplete="off" role="combobox" aria-expanded={isOpen} aria-controls="command-results"
            aria-autocomplete="list" aria-activedescendant={isOpen && matches[active] ? `command-${matches[active].id}` : undefined}
            value={query} onFocus={() => setOpen(true)} onChange={(event) => { setOpen(true); setQuery(event.target.value); setActive(0) }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { setOpen(false); search.current?.blur() }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setOpen(true)
                const delta = event.key === 'ArrowDown' ? 1 : -1
                setActive((index) => (index + delta + matches.length) % (matches.length || 1))
              }
            }} />
          <kbd>Ctrl K</kbd>
          {isOpen && <ul className="command-results" id="command-results" role="listbox" aria-label="Search results">
            {matches.map((item, index) => <li id={`command-${item.id}`} role="option" aria-selected={active === index} key={item.id}
              onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)} onMouseEnter={() => setActive(index)}>
              <strong>{item.id}</strong><span>{item.label}</span><small>{item.kind}</small>
            </li>)}
            {!matches.length && <li role="presentation" className="no-results">No matching symbol or workspace</li>}
          </ul>}
        </form>
        <div className="top-actions">
          <span className={`mode-pill ${market?.mode ?? 'waiting'}`}><i />{modeLabel(market?.mode, market?.timing)}</span>
          <button type="button" className="icon-btn" onClick={onRefresh} title="Refresh workspace" aria-label="Refresh workspace">
            <RefreshCw size={17} />
          </button>
        </div>
      </header>
      <aside className={`sidebar ${isMenuOpen ? 'mobile-open' : ''}`} aria-label="Sidebar">
        <nav aria-label="Workspaces">
          {navigation.map(({ id, label, icon: Icon }, index) => (
            <button type="button" className={`nav-item ${page === id ? 'selected' : ''} ${index === 6 ? 'nav-break' : ''}`}
              aria-current={page === id ? 'page' : undefined} aria-label={label} title={label} key={id}
              onClick={() => { onNavigate(id); setMenuOpen(false) }}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
              {id === 'alerts' && triggerCount > 0 && <em>{triggerCount}</em>}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <button type="button" className="nav-item shortcut-link" onClick={() => search.current?.focus()}>
            <Command size={16} /><span>Command search</span><ArrowRight size={13} />
          </button>
          <span className="version">BOOMberg <span>v0.1.0</span></span>
        </div>
      </aside>
      <div className="tape" aria-label="Market highlights">
        {bellwethers.map((symbol) => {
          const quote = market?.data.find((item) => item.symbol === symbol)
          if (!quote) return null
          return <button type="button" key={symbol} onClick={() => onSymbol(symbol)}>
            <strong>{symbol}</strong><span>{number(quote.price, quote.assetClass === 'FX' ? 4 : 2)}</span>
            <span className={direction(quote.changePercent)}>{percent(quote.changePercent)}</span>
          </button>
        })}
        <span className="tape-clock">{market ? `${clock(market.asOf)} UTC` : '—'}</span>
      </div>
      <main className="main" id="main-content">{children}</main>
    </div>
  )
}
