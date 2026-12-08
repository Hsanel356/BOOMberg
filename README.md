# BOOMberg

BOOMberg is an MIT-licensed financial research workstation. It runs locally in a browser with eight workspaces, built-in demo data, a JSON and CSV API, and an Excel add-in.

## Run locally

Install Node.js 22.12 or newer, then run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the workstation](http://127.0.0.1:5173/). Both the UI and the API start together. Demo data is available without an account or credentials. Set `BOOMBERG_WEB_PORT` and `BOOMBERG_API_PORT` to change the default ports.

- Use **Ctrl+K** or **/** to search for a symbol or workspace. **Enter** opens the selected result.
- Open **Screener** to filter the instrument catalog. Star a symbol to pin it to the local watchlist.
- Open **Security** to switch chart intervals, download price history, and view company research for supported US equities.
- Open **Portfolio** to edit the sample USD book and run asset-class shocks. The watchlist, portfolio, and alert rules persist in this browser.

## Workspaces

| Workspace | Features |
|---|---|
| Overview | Cross-asset quotes, chart, watchlist, and market headlines |
| Security | Candlestick and area charts, OHLCV history, price statistics, selected EDGAR annual financials and filings, and company news |
| Screener | Filters by asset class, lookup by name or symbol, sorting, and watchlist controls |
| Portfolio | Editable USD positions and cash, P&L, exposure, and three mark-to-market scenarios |
| News | Market or instrument headlines and links to the original publisher when supplied |
| Economics | Latest and prior readings, observation dates, and CSV export |
| Alerts | Local price thresholds evaluated against quotes when the workspace loads or refreshes |
| Integrations | Configuration status, API links, CSV downloads, and Excel examples |

This release is a research workstation. Bloomberg's proprietary content and network, exchange order routing, institutional chat, and real-time exchange feeds are outside its current scope.

## Connect data and spreadsheets

To enable external data, copy `.env.example` to `.env`, set the provider variable, and restart BOOMberg. Frankfurter and Coinbase Exchange accept keyless opt-in. Twelve Data, FRED, and Finnhub use your own credentials. SEC EDGAR requires a user-agent identity with a monitored contact email.

The [integration reference](docs/INTEGRATIONS.md) covers each adapter and its data terms, the API response format, Python and Excel Power Query access, and additional market and macroeconomic APIs. The application marks synthetic fixtures, published observations, historical prices, reference rates, and exchange snapshots so clients can preserve provenance.

The [Excel add-in guide](addons/excel/README.md) covers HTTPS setup and manifest sideloading. The add-in includes a task pane for importing data into sheets and formulas for retrieving quotes and bar history.

## Development

- `src/components/` and `src/screens/` contain the React UI, with reusable calculations in `src/analytics/`.
- `server/` owns the HTTP contract, normalized provider adapters, and demo fixtures.
- `addons/excel/` contains the Office.js task pane, worksheet formulas, manifest, and local HTTPS bridge.
- `npm test` runs the API, analytics, EDGAR, and Excel module tests.
- `npm run build` type-checks and bundles the UI. `npm start` serves the built UI and starts the API for local use.

The [MIT license](LICENSE) applies to BOOMberg source code. The [integration reference](docs/INTEGRATIONS.md#open-source-components) credits bundled libraries and points to third-party data terms.
