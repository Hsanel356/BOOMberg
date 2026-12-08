import { useEffect, useState } from 'react'
import { useApi } from './api'
import { Shell } from './components/Shell'
import { navigation } from './components/navigation'
import type { Page } from './components/navigation'
import { Notice } from './components/Common'
import { Alerts, Economics, Integrations, News, isTriggered } from './screens/Information'
import { Overview, Screener, Security } from './screens/Markets'
import { PortfolioScreen } from './screens/Portfolio'
import { useAlerts, usePortfolio, useWatchlist } from './storage'
import type { Quote } from './types'

function readLocation(): { page: Page; symbol: string } {
  const [route, selected] = window.location.hash.slice(1).split('/')
  const page = navigation.find((entry) => entry.id === route)?.id ?? 'overview'
  const symbol = selected && /^[A-Z0-9._-]{1,14}$/.test(selected) ? selected : 'AAPL'
  return { page, symbol }
}

export function App() {
  const [{ page, symbol }, setLocation] = useState(readLocation)
  const [revision, setRevision] = useState(0)
  const [watchlist, setWatchlist] = useWatchlist()
  const [portfolio, setPortfolio] = usePortfolio()
  const [alerts, setAlerts] = useAlerts()
  const market = useApi<Quote[]>('/api/markets', revision)
  const quotes = market.value?.data ?? []

  useEffect(() => {
    const updateLocation = () => setLocation(readLocation())
    window.addEventListener('hashchange', updateLocation)
    return () => window.removeEventListener('hashchange', updateLocation)
  }, [])

  function navigate(nextPage: Page, nextSymbol = symbol) {
    window.location.hash = `${nextPage}/${nextSymbol}`
  }

  function toggleWatch(symbolToToggle: string) {
    setWatchlist((list) => list.includes(symbolToToggle) ? list.filter((item) => item !== symbolToToggle) : [...list, symbolToToggle])
  }

  const marketProps = {
    market: market.value, symbol, revision, watchlist, onTrack: toggleWatch,
    onSelect: (ticker: string, openSecurity = false) => navigate(openSecurity ? 'security' : page, ticker),
    onScreener: () => navigate('screener'), onNews: () => navigate('news'),
  }

  let content
  switch (page) {
    case 'overview': content = <Overview {...marketProps} />; break
    case 'security': content = <Security {...marketProps} />; break
    case 'screener': content = <Screener {...marketProps} />; break
    case 'portfolio':
      content = <PortfolioScreen portfolio={portfolio} quotes={quotes}
        onCash={(cash) => setPortfolio((previous) => ({ ...previous, cash }))}
        onHolding={(holding) => setPortfolio((previous) => {
          const exists = previous.holdings.some((item) => item.symbol === holding.symbol)
          const holdings = exists ? previous.holdings.map((item) => item.symbol === holding.symbol ? holding : item) : [...previous.holdings, holding]
          return { ...previous, holdings }
        })}
        onRemove={(ticker) => setPortfolio((previous) => ({ ...previous, holdings: previous.holdings.filter((item) => item.symbol !== ticker) }))} />
      break
    case 'news': content = <News quotes={quotes} revision={revision} />; break
    case 'economics': content = <Economics revision={revision} />; break
    case 'alerts':
      content = <Alerts quotes={quotes} initialSymbol={symbol} alerts={alerts}
        onAdd={(alert) => setAlerts((previous) => [...previous, alert])}
        onRemove={(id) => setAlerts((previous) => previous.filter((item) => item.id !== id))} />
      break
    case 'integrations': content = <Integrations revision={revision} />; break
  }

  return <Shell page={page} market={market.value} triggerCount={alerts.filter((alert) =>
    isTriggered(alert, quotes.find((quote) => quote.symbol === alert.symbol))).length}
    onNavigate={navigate} onSymbol={(ticker) => navigate('security', ticker)}
    onRefresh={() => setRevision((value) => value + 1)}>
    {market.error && <Notice message={`Market data: ${market.error}`} />}
    {market.value?.warnings.map((warning) => <Notice key={warning} message={warning} />)}
    {content}
  </Shell>
}
