# NSE Portfolio Dashboard

A local, dependency-free dashboard for a ZiiDi Trader account on the Nairobi Securities Exchange. It turns your trade ledger and cash balance into figures, charts, plain-language analyst notes and six-month stress tests.

Everything runs on your own computer. There is nothing to install apart from Node.js.

## What it shows

| Section | What you get |
| --- | --- |
| **Summary** | Account value (shares plus cash), gain or loss, move on the day, fees paid, and a value-against-cost chart |
| **Analyst notes** | Ranked, rule-based observations with their evidence: concentration, liquidity, fee drag, cash level, 52-week context, dividends, open records. An optional **Ask Claude** panel answers free-form questions |
| **Performance** | A bridge chart showing where the gain or loss comes from (fees, then each stock's price move), per-stock gain or loss, and when the money went in |
| **Allocation** | Donut of stocks and cash, sector exposure, concentration measures (top weight, effective positions, Herfindahl index) |
| **Holdings** | Shares, average cost with fees, price, day move, weight, gain or loss, 52-week range strip, six-month move |
| **Risk** | Bear, base and bull six-month scenarios you can edit, a two-way stress grid, and a sell-side liquidity chart with a market-sell simulator |
| **Costs** | Fee on every buy, order size against fee, round-trip cost and break-even rise |
| **Records** | Trade ledger, expected dividends (and ones you probably missed), open items you can tick off, orders and receipts, data sources |

Amounts can be shown in KSh, US dollars or euros, and the page follows your system light or dark theme.

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
cd nse-portfolio-dashboard
npm start
```

Then open <http://localhost:5173>. No `npm install` is needed because the project has no dependencies.

Other ways to run it:

- **Double-click `dist/standalone.html`.** One file with the data built in. Works offline (fonts fall back to system fonts). The refresh and Ask Claude features need the server.
- **Any static file server**, for example `python3 -m http.server -d public 8000`. Same as above: no refresh and no Ask Claude.

## Keeping it up to date

All of your data lives in two files in `public/data/`.

**`portfolio.json`** holds your cash balance, trades, open items and order book.

- After you trade, add a line to `trades`. Use the amount ZiiDi actually charged or credited in `total`:

  ```json
  { "id": "T9", "date": "2026-10-14", "ticker": "UNGA", "side": "sell", "qty": 17, "price": 39.50, "total": 660.10 }
  ```

  Buys are `"side": "buy"` with `total` including fees. Sells are `"side": "sell"` with `total` after fees. Average-cost accounting is used, and realised results are tracked.
- Update `account.cash` to your new cash balance. The dashboard does not move cash for you.
- Change `assumptions` to set the exit fee, withholding tax and scenario shocks (they can also be edited on the page).

**`prices.json`** holds end-of-day quotes as dated snapshots, plus 52-week ranges, six-month moves, dividend history, the index and exchange rates.

- **Type prices in:** choose *Custom prices* in the page header. Nothing else is needed.
- **Refresh from the web:** `npm run refresh` (or the *Refresh prices* button when the server is running) reads the Mansa Markets stock page for each ticker you hold and adds a new snapshot. See *Honest status* below.
- **Edit by hand:** add a snapshot object with a `date` and a `quotes` map.

Every snapshot you add shows up in the *Prices as of* menu, and the value-against-cost chart gets a new point for it.

## Optional: Ask Claude

The analyst notes always work with no setup. To also ask free-form questions about your numbers:

1. Get an API key from <https://console.anthropic.com>.
2. Copy `.env.example` to `.env` and paste the key after `ANTHROPIC_API_KEY=`.
3. Restart with `npm start`. The panel shows *Claude through your local server*.

The server forwards your question and a compact summary of the numbers on screen (account value, holdings, performance, scenarios and the titles of the analyst notes) to the Anthropic API. It does not send your raw ledger or your key to the browser. The model is set by `ANTHROPIC_MODEL` and can be changed in `.env`.

Claude is told to use only the supplied data, to set out considerations rather than tell you to buy or sell, and to say when something is missing.

## Other commands

```bash
npm run build     # rebuild dist/standalone.html from public/
npm test          # 21 tests: calculations, insights, charts, server, price parser, build
```

## How the numbers work

- **Cost** is what you paid, fees included. **Gain or loss** is value now minus cost. **Before fees** uses the share price you traded at, which separates fees from price moves.
- **Fee on a buy** is `total paid - quantity x price`. Your 8 buys averaged 1.49% (1.5% to 1.75% on most orders, 2.5% to 2.9% on the two orders under KSh 200, and nothing on the KPC order).
- **Exit fee** is an assumption (default 1.6%, matching your average buy). It drives *If you sold everything* and the break-even rise.
- **Move on the day** uses each quote's own change and skips quotes from an earlier session.
- **Scenarios** move every stock in a straight line to the end figure you set over six months, then add expected dividends after withholding tax. They are stress tests, not forecasts.
- **Expected dividends** repeat last year's ex-date, pay date and amount for each stock you hold. Nothing here is declared. A dividend whose usual ex-date fell before your first purchase is flagged as probably missed.
- **Liquidity** walks the bid side of the order book in `portfolio.json` to estimate a market-sell fill. The book is a single undated screenshot, so it is a sketch.

## Project layout

```
nse-portfolio-dashboard/
  server.js                 local server: static files, /api/refresh, /api/insights
  package.json              scripts only, no dependencies
  .env.example              settings for Ask Claude
  public/
    index.html              page structure
    css/styles.css          design tokens, light and dark themes
    js/calc.js              pure maths (also used by the tests)
    js/insights.js          rule-based analyst notes
    js/charts.js            SVG chart builders
    js/ai.js                optional Ask Claude client
    js/app.js               loads data, renders every section
    data/portfolio.json     your trades, cash, open items, order book
    data/prices.json        quotes, ranges, dividends, index, FX
  scripts/
    refresh-prices.js       best-effort end-of-day price reader
    build-standalone.js     bundles one-file dist/standalone.html
  test/                     node:test suites
  dist/standalone.html      pre-built single-file version
```

## Honest status

- **Prices are end-of-day, not live.** A web page cannot stream NSE data by itself. The refresh script reads public stock pages, which is a plain HTML read and not an official API. It was written against the page text as it looked on 9 Oct 2026 and is tested here only against a fixture, not against the live site. If the layout changes it reports which tickers failed and leaves your existing prices untouched. Mansa Markets also offers a developer API, so check their terms before polling often. The script waits between requests on purpose.
- **KPLC's quote was a session older** than the rest in the bundled 9 Oct snapshot. The dashboard flags this.
- **The NBV receipt (300 shares, KSh 382.55) is still unresolved.** It is listed under open items and shown as an analyst note until you find it in order history.
- **No chart of daily history.** Only the dated snapshots in `prices.json` are plotted. Add a snapshot each time you refresh and the line fills in.
- **Not financial advice.** This is a personal tracking tool. Small NSE stocks can be thin, and the scenario figures are assumptions.

## Privacy

Your data stays in the two JSON files on your machine. The only network traffic is the optional price refresh (requests to mansamarkets.com), the optional Ask Claude call (a summary to api.anthropic.com using your key), and Google Fonts if you are online.
