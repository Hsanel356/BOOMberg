# BOOMberg integrations

The local API serves the terminal and spreadsheet clients. The default data set is synthetic and includes securities, price history, headlines, and economic series. It is suitable for developing and testing workflows. External sources report their origin and timestamp so clients can distinguish observed data from demo fixtures.

## Local API

The default server address is `http://127.0.0.1:4174`. Set `BOOMBERG_API_PORT` to change the standalone server port. The terminal uses the same endpoints under its own origin in development.

| GET endpoint | Response data |
|---|---|
| `/api/health` | Server status |
| `/api/markets` | Supported instruments with price, absolute and percentage change, currency, asset class, timestamp, and row-level provenance. Use `?symbol=SPY` for one instrument. |
| `/api/quote?symbol=SPY` | Single quote as an object, with the same fields as a market row. |
| `/api/history?symbol=SPY&range=1M` | Open, high, low, and close observations, with volume when available. The accepted ranges are `1D`, `1W`, `1M`, `3M`, and `1Y`. Append `&format=csv` to download rows with source, mode, and as-of metadata. |
| `/api/news?symbol=NVDA` | Headlines with publisher, timestamp, related symbols, and a source link when available. Omit the symbol for the general feed. |
| `/api/economics` | Indicators with observation time, region, units, current and previous values, and row-level provenance |
| `/api/research?symbol=AAPL` | Recent material filing metadata and selected annual financial facts for supported US companies. |
| `/api/providers` | The provider catalog, configuration status, capabilities, and documentation links |

A CSV response is available for markets, history, and economics by appending `format=csv` to the query string.

A successful JSON response wraps its payload in `{data, source, mode, asOf, warnings, timing}`. `mode` is `demo`, `live`, or `mixed`. Here `live` means the values came from a configured external source. `timing` distinguishes historical prices, reference rates, trade snapshots, published records, mixed timing, and synthetic observations. For a mixed snapshot, use each quote or indicator's source, mode, and observation timestamp when displaying or exporting that row. The server reports failures with an HTTP error status and `{error: {code, message}}`.

```powershell
Invoke-RestMethod 'http://127.0.0.1:4174/api/markets'
Invoke-RestMethod 'http://127.0.0.1:4174/api/history?symbol=SPY&range=1M'
```

### Instrument conventions

- Symbols are BOOMberg identifiers mapped by the server to each provider's identifiers. Use `/api/markets` to discover the available instruments.
- `SPY`, `QQQ`, and `DIA` are index-tracking ETFs. `TLT` is a bond ETF. `GLD` and `USO` are commodity-linked funds. Their security prices represent the funds and can differ from their benchmarks or the underlying instruments.
- An FX symbol gives the number of units of the quote currency per base currency, so `EURUSD` is USD per EUR. Use row or series currency metadata when comparing instruments.
- Treat provider credentials as server configuration. API consumers use the local BOOMberg endpoint and do not need upstream credentials in a browser or workbook.

## Spreadsheet and scripting clients

- **Excel add-in.** The [Excel module](../addons/excel/README.md) provides a task pane for importing quotes and history into a workbook. Use `=BOOMBERG.QUOTE("AAPL","price")` for one quote field, `=BOOMBERG.QUOTE("AAPL","mode")` for its provenance mode, or `=BOOMBERG.HISTORY("AAPL","1M")` for a table. Run its HTTPS server and sideload its manifest in a compatible Excel version. [Microsoft Excel custom functions](https://learn.microsoft.com/office/dev/add-ins/excel/custom-functions-overview)
- **Excel Power Query** can read the JSON endpoints through **Data → From Web**. Expand the top-level `data` value to a table and keep the source and mode alongside financial values. [Microsoft Power Query Web connector](https://learn.microsoft.com/power-query/connectors/web/web)
- **LibreOffice Calc and Excel** can open CSV snapshots exported from the terminal or downloaded from the history endpoint. Import timestamps explicitly and preserve the provenance columns. [LibreOffice Calc text and CSV import](https://help.libreoffice.org/latest/en-US/text/scalc/guide/csv_files.html) · [Microsoft Power Query Text/CSV connector](https://learn.microsoft.com/en-us/power-query/connectors/text-csv)
- **Python, R, and other HTTP clients** can consume the JSON endpoints directly. For Python, the standard library is enough to fetch and decode a response. Use pandas or a similar package to tabulate the resulting list when needed. [Python urllib.request](https://docs.python.org/3/library/urllib.request.html) · [pandas DataFrame.from_records](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.from_records.html)

```python
import json
from urllib.request import urlopen

with urlopen("http://127.0.0.1:4174/api/history?symbol=SPY&range=1M", timeout=10) as response:
    history = json.load(response)

print(history["source"], history["mode"], history["asOf"])
for point in history["data"]["points"][-5:]:
    print(point["time"], point["close"])
```

## Provider inventory

The runtime catalog at `/api/providers` reports the adapters available in this checkout and their configuration. Start with one adapter, check the records it populates, then enable other services as needed. Set its environment value on the server and restart the terminal.

| Adapter | Environment variable | BOOMberg coverage |
|---|---|---|
| Twelve Data | `BOOMBERG_TWELVE_DATA_KEY` | US-listed equities and ETF closes, daily bars, and intraday bars on supported plans. The market overview requests up to eight snapshots to limit API credit use. Query an individual symbol for a listed instrument outside that batch. [Request documentation](https://support.twelvedata.com/en/articles/5620512-how-to-create-a-request) · [Data terms](https://twelvedata.com/terms) |
| Frankfurter | `BOOMBERG_ENABLE_FRANKFURTER=1` | Daily FX reference rates for the supported currency pairs. [Frankfurter API](https://frankfurter.dev/) · [Rates terms](https://frankfurter.dev/license/) |
| Coinbase Exchange | `BOOMBERG_ENABLE_COINBASE=1` | Venue-specific Bitcoin and Ether USD trade snapshots and candles. [Candle documentation](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) · [Market data terms](https://www.coinbase.com/legal/market_data) |
| FRED | `BOOMBERG_FRED_KEY` | Published US macroeconomic observations. [Observations API](https://fred.stlouisfed.org/docs/api/fred/series_observations.html) · [FRED legal notices](https://fred.stlouisfed.org/legal/) |
| Finnhub | `BOOMBERG_FINNHUB_KEY` | Market and company news metadata. [Finnhub API](https://finnhub.io/docs/api) · [Finnhub commercial data licensing](https://api.finnhub.io/pricing-startups-and-enterprise) |
| SEC EDGAR | `BOOMBERG_SEC_USER_AGENT` | Company filings and selected annual financial facts for `AAPL`, `MSFT`, `NVDA`, `TSLA`, `AMZN`, `GOOGL`, `META`, and `JPM`. Set this to an identifier for your organization and a monitored contact email, such as `Example Organization reports@example.org`. [SEC EDGAR APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) · [SEC automated access requirements](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data) |

The EDGAR response returns up to 12 recent material filings and selected annual US GAAP facts. Where available, the facts cover revenue, net income, diluted earnings per share, total assets, total liabilities, and cash and cash equivalents. The financial fields share one fiscal period and retain the reported unit, taxonomy tag, period end, filing date, and form. Duration facts such as annual income also include their period start. JPMorgan's revenue is omitted because contract revenue can exclude major bank income. [SEC company facts and submissions](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)

### Additional sources

The following documented APIs cover workflows beyond the adapters above. Access credentials, permitted caching, attribution, and public redistribution depend on the provider and dataset. Open-source code licenses for tools such as Frankfurter cover their code. Their upstream data sources publish their own terms. [Frankfurter code license and rates terms](https://frankfurter.dev/license/)

| Workflow | Potential source and advertised capability |
|---|---|
| FX reference rates | **Frankfurter** offers daily institutional reference rates, historical series, and a self-hostable server. For directly published euro-area statistics, the ECB exposes its data through SDMX. [Frankfurter](https://frankfurter.dev/) · [ECB Data Portal](https://data.ecb.europa.eu/help/api/overview) |
| US equity and options market data | **Alpaca** offers quotes, bars, and trade data with access driven by feed and plan. **Massive** offers historical and streaming data for stocks, options, futures, indices, and more. [Alpaca Market Data](https://docs.alpaca.markets/us/v1.1/docs/about-market-data-api) · [Massive REST API](https://massive.com/docs/rest/quickstart) |
| Multi-asset market data | **Alpha Vantage** documents stock, options, FX, crypto, fundamental, and economic endpoints. **Twelve Data** documents REST and WebSocket data for equities, FX, crypto, ETFs, and funds. [Alpha Vantage API](https://www.alphavantage.co/documentation/) · [Alpha Vantage terms](https://www.alphavantage.co/terms_of_service/) · [Twelve Data API](https://twelvedata.com/docs/) · [Twelve Data terms](https://twelvedata.com/terms) |
| Crypto | **CoinGecko** supplies aggregated token market prices, volumes, and time series under its API plan. **Kraken** exposes exchange-specific data through REST and WebSocket. Make the aggregated or venue-specific nature of a price visible in the client. [CoinGecko API](https://www.coingecko.com/en/api/) · [Kraken API](https://docs.kraken.com/) |
| Company filings and fundamentals | **SEC EDGAR** exposes submission histories and reported XBRL facts. Follow its automated access policy and preserve filing dates and period definitions when mapping facts to the company view. [SEC EDGAR APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) · [SEC developer resources](https://www.sec.gov/about/developer-resources) |
| Economic data and vintages | **FRED** indexes macro time series and **ALFRED** exposes revisions and vintages. **BLS** and **BEA** provide structured access to employment, price, output, and national accounts statistics. [FRED and ALFRED API](https://fred.stlouisfed.org/docs/api/fred/) · [FRED legal notices](https://fred.stlouisfed.org/legal/) · [BLS API](https://www.bls.gov/developers/) · [BEA API and open-source clients](https://www.bea.gov/resources/for-developers) |
| International economics | **World Bank Indicators** covers country and regional series. **ECB SDMX** provides euro-area financial and economic statistics. [World Bank Indicators API](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392) · [ECB SDMX](https://data.ecb.europa.eu/help/api/overview) |
| Government debt and yields | **US Treasury Fiscal Data** provides datasets including federal debt and Treasury statements. The **Treasury interest rate** service publishes daily yield curves. [Fiscal Data API](https://fiscaldata.treasury.gov/api-documentation/) · [Daily Treasury rates](https://home.treasury.gov/resource-center/data-chart-center/interest-rates) |
| Energy and futures positioning | **EIA** offers energy price, inventory, and production series. **CFTC Commitments of Traders** publishes futures positioning reports. [EIA Open Data](https://www.eia.gov/opendata/documentation.php) · [CFTC Commitments of Traders](https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm) |
| News and event monitoring | **GDELT DOC API** can find publisher links and titles by topic. Each publisher's terms govern full-text use. Company filing alerts can also use public EDGAR submission data. [GDELT DOC API](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) · [SEC developer resources](https://www.sec.gov/about/developer-resources) |

## Adding a provider

Put provider-specific symbols, URLs, credentials, response decoding, and cadence in the server adapter. Normalize dates and numbers at the adapter boundary. Preserve provider identifiers and timestamps for troubleshooting. Surface timeouts, missing entitlements, missing instruments, and quota failures as warnings wherever demo fallback is used. Keep any fixture or sample payload explicitly marked synthetic or associated with its allowed use.

For trades and order execution, market-data coverage and quote entitlements are separate from broker execution access. Model or paper execution can use its own holdings and order state. A future broker adapter should preserve the broker's order identifiers, explicitly identify paper or live mode, and reconcile submitted orders against fills and cancellations.

## Analytics conventions

- **Securities.** Return is the simple close-to-close change in percent. The moving average is arithmetic and uses 20 observations by default. Volatility uses the sample standard deviation of log returns, annualized with the square root of the configured periods per year. Use the actual observation frequency for intraday bars or instruments that trade every day. [MIT OpenCourseWare finance lecture notes](https://ocw.mit.edu/courses/18-642-topics-in-mathematics-with-applications-in-finance-fall-2024/mit18_642_f24_lec17_1.pdf)
- **Portfolios.** Inputs use a common currency. Position exposure is signed quantity times price. Unrealized P&L is signed quantity times the difference between market price and unit cost. Portfolio unrealized P&L percentage uses gross opening cost. Position and cash weights use net portfolio value when it is positive.
- **Scenarios and benchmarks.** A scenario is a mark-to-market change by asset class, with cash held unchanged. Benchmark comparison uses the first and last shared timestamps. Provide a cash-flow-adjusted return index if deposits or withdrawals would distort the comparison.

## Open-source components

| Component | Role and license |
|---|---|
| React | UI components, MIT. [React license](https://github.com/facebook/react/blob/main/LICENSE) |
| Vite | Development server and production bundling, MIT. [Vite license](https://github.com/vitejs/vite/blob/main/LICENSE.md) |
| TypeScript | Type checking, Apache-2.0. [TypeScript license](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) |
| Lucide | Interface icons, ISC with included Feather icons under MIT. [Lucide license](https://github.com/lucide-icons/lucide/blob/main/LICENSE) |
| TradingView Lightweight Charts™ | Chart rendering, Apache-2.0. Copyright (с) 2025 TradingView, Inc. [TradingView](https://www.tradingview.com/) · [Upstream notice](https://github.com/tradingview/lightweight-charts/blob/v5.3.0/NOTICE) |
| Inter and IBM Plex Mono | Locally bundled webfonts, SIL Open Font License 1.1. [Inter license](https://fontsource.org/fonts/inter/about) · [IBM Plex Mono license](https://fontsource.org/fonts/ibm-plex-mono/about/) |
