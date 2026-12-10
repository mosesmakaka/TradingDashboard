# Ziidi Assist

The project claims **Ziidi Assist** as its product name. It is not registered
or formally cleared as a trademark; see [TRADEMARKS.md](TRADEMARKS.md).

A dashboard for a ZiiDi Trader account on the Nairobi Securities Exchange. It turns your trade ledger and cash balance into figures, charts, plain-language analyst notes and six-month stress tests. The local Node.js server and Cloudflare Worker protect the dashboard and its data with passkeys. Local user data lives in separate folders under `.data/users/`; the pre-existing `.data/portfolio.json` and `.data/prices.json` remain the owner's files.

## What it shows

| Section | What you get |
| --- | --- |
| **Summary** | Account value (shares plus cash), gain or loss, move on the day, fees paid, and a value-against-cost chart |
| **Analyst notes** | Ranked, rule-based observations with their evidence: concentration, liquidity, fee drag, cash level, 52-week context, dividends, open records. **AI Assistance** interprets dated portfolio figures with OpenAI gpt-oss-20b on Cloudflare Workers AI |
| **Performance** | A bridge chart showing where the gain or loss comes from (fees, then each stock's price move), per-stock gain or loss, and when the money went in |
| **Allocation** | Donut of stocks and cash, sector exposure, concentration measures (top weight, effective positions, Herfindahl index) |
| **Watchlist and market reference** | Search known reference instruments, pin/remove on this device, and distinguish stored quote dates from missing prices |
| **Holdings** | Search and sort shares, average cost with fees, price, day move, weight, gain or loss, 52-week range strip, six-month move |
| **Risk** | Bear, base and bull six-month scenarios you can edit, a two-way stress grid, and a sell-side liquidity chart with a market-sell simulator |
| **Costs** | Fee on every buy, order size against fee, round-trip cost and break-even rise |
| **Records** | Trade ledger with local CSV export, expected dividends (and ones you probably missed), open items you can tick off, orders and receipts, private M-Pesa statement import/reconciliation, data sources |

The React overview shows account value, a position and cash breakdown, and daily comparisons. Select a holding in Account mix to inspect its recorded prices. Under Daily changes, choose two saved dates to compare them, or select Latest session to follow new quotes. The history table always compares consecutive saved dates. Unquoted dates are never interpolated. On narrower screens the account cards and analysis panels stack.

Account values can be shown in KSh, US dollars or euros; exchange prices and ledger figures remain explicitly labeled in KSh. A grouped desktop navigation rail gives way to a compact mobile tab bar and searchable More menu on phones. The page follows your system light or dark theme, with optional theme, density and blue/orange status-color preferences saved on-device. Holdings are filterable and sortable; a device-local watchlist explores only instruments in the saved reference data. A quote outside its saved 52-week range is flagged rather than placed misleadingly on the range strip. Ctrl/Cmd+K opens section navigation. Prices remain dated snapshots, not a live feed. The original Ziidi Assist mark and interface assets are bundled locally; no third-party font, icon or visual-asset service is required.

## Run locally

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
cd nse-portfolio-dashboard
npm ci
npm start
```

Before starting, set `AUTH_SETUP_TOKEN` to a random secret at least 32 characters long. Open <http://localhost:5173/login> and use that token once to register the original owner's passkey. Local state and copied owner data are stored in the ignored `.data/` directory. To enable signup, account invitations, and recovery locally, set `EMAIL_DELIVERY_URL` and `EMAIL_DELIVERY_TOKEN` to an HTTPS adapter implementing the JSON contract described above.

To enable quote refresh locally, put `RAPIDAPI_NSE_KEY` in the ignored `.env` file (copy `.env.example` as needed). RapidAPI is preferred when configured; `MANSA_API_KEY` remains an optional fallback. Both keys are sent only from the backend and are not needed to use saved prices or the dashboard. Never paste either key into chat, source code, a URL, or a client-side variable.

Do not serve `public/` with a generic static file server. That bypasses authentication and exposes the portfolio JSON.

To make a shareable, offline product demo, run `npm run build:demo` and open or share `dist/demo.html`. It uses the iPhone app’s synthetic portfolio and needs no account.

`npm run build` creates `dist/standalone.html` with the complete portfolio data embedded. It is not access-controlled; never publish or share it.

## Install and offline behavior

On `localhost` or the deployed HTTPS origin, sign in and use your browser's **Install app** action (or **Add to Home Screen** on iOS). The app manifest, local icons, standalone presentation, safe-area spacing and service worker provide the installable shell. The service worker keeps only a versioned, allowlisted generic offline page, generic CSS, the manifest and brand icons. Updates wait for you to choose **Update app**; they do not reload an active dashboard automatically.

Offline is deliberately not an offline portfolio mode. The generic offline page does not contain or display account information and says clearly that it is not showing current account or market information. Holdings, prices, cash, M-Pesa imports, statements, passkey/authentication routes, account APIs and user-specific responses are never stored by the service worker. A connection is required to load account data; the dashboard marks connection loss and continues to show the saved quote's source and as-of date rather than implying it is live. The signed-in dashboard and its API responses are also sent with `no-store` headers.

The layout adapts across phone, tablet and desktop sizes, supports keyboard focus and a skip link, preserves browser zoom, and uses semantic landmarks and labels. Display settings offer system, reduced, or off motion plus Calm mode; OS reduced-motion changes are followed while using the system setting. Charts fade or scale into view, and loading placeholders pulse with opacity; reduced motion collapses these effects and Off/Calm mode disables decorative motion. A temporary privacy shield covers the dashboard without changing stored data, and the searchable keyboard palette links to sections and common search actions. Sticky/floating navigation uses a restrained CSS glass-like approximation with solid fallbacks for reduced transparency and unsupported blur; it is not Apple's native Liquid Glass or a refraction shader. Financial charts, cards, and tables remain opaque for legibility.

## Deploy free from GitHub with Cloudflare

Keep the GitHub repository private. The deployed Worker has a public HTTPS URL so account holders can sign in; its routes require a passkey session before returning portfolio data. Do not publish `dist/standalone.html`, which contains the original owner's portfolio without login protection.

The deployment is designed for the **Cloudflare Workers Free plan** and **D1 Free plan**. Current published free limits are 100,000 Worker requests/day, 10 ms CPU per invocation, 5 million D1 rows read/day, 100,000 D1 rows written/day, and 5 GB total D1 storage. If usage reaches free limits, requests or database operations can fail until the limit resets; do not upgrade to a paid plan if you want to keep this free. Check [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) for current limits.

Set up the Cloudflare account and database:

1. In Cloudflare, create a D1 database named `nse-portfolio-dashboard` on the Free plan and put its database ID in `wrangler.toml`.
2. For an existing deployment, export a D1 backup before deploying the schema change (for example, `npx wrangler d1 export nse-portfolio-dashboard --remote --output "$HOME/nse-portfolio-before-multiuser.sql"`). Keep this sensitive file outside Git and retain it until the migrated dashboard and owner sign-in have been verified. The new migration is additive: it creates the legacy-owner account, assigns existing credentials/sessions/invites to it, and copies any existing dashboard data into that owner's data namespace. It does not copy owner data to new accounts or remove the legacy tables. If migration verification fails, use the backup/Cloudflare recovery process rather than deleting or recreating the database.
3. Create a Cloudflare API token with **Workers Scripts: Edit** and **D1: Edit** permissions for your account, then create a Worker connected to this private repository and select `main`. In the Worker’s build settings, select that token, set the **Build command** to `npm run db:apply`, and the **Deploy command** to `npm run deploy`. Do not commit the token; Workers Builds stores it in Cloudflare.
4. In the Worker’s **Settings → Variables and Secrets**, configure `AUTH_SETUP_TOKEN` only for a new database that has no owner passkey. Existing D1 credentials are retained by the migration, so the owner continues signing in with the existing passkey. Never commit or share the setup token. For RapidAPI, add a key subscribed to a $0 plan as the Worker secret `RAPIDAPI_NSE_KEY` (or run `npx wrangler secret put RAPIDAPI_NSE_KEY`). RapidAPI is preferred when configured; MansaAPI remains the fallback if this secret is absent. Never paste either key into chat, source code, a URL, or a client-side variable.
5. Configure an email delivery adapter before enabling email-dependent signup, account invitations, recovery, or adding a recovery email. The Worker accepts either a Cloudflare `EMAIL_DELIVERY` service binding that handles `POST /send` with `{ "to", "subject", "text" }`, or an HTTPS `EMAIL_DELIVERY_URL` plus `EMAIL_DELIVERY_TOKEN` using the same JSON contract and bearer authorization. The adapter is responsible for the verified sender address/domain and provider credentials; the app deliberately does not choose an email vendor. Without this configuration, email-dependent actions fail closed with a configuration error.
6. Open the Worker’s HTTPS URL and sign in as the migrated owner using the existing passkey (or use the setup token once on a fresh database). Open **Manage account access** to verify an email for owner recovery and to invite other users. Public signup also requires email verification. Each new account starts with an empty portfolio and gets private per-user data; invitations expire after 24 hours and recovery links after 30 minutes. Email sends are rate-limited.

Choose **Sign in with a passkey** to select a saved account on this device or a nearby device. For an older key, expand **Use an account-specific passkey**. Enter the account email, or leave it blank for the original owner, then select **Continue with this account**. Email signup and recovery appear when the deployment has an email adapter.

The owner remains a separate legacy account. Its existing passkeys and D1 portfolio are preserved, while newly registered accounts cannot read them and start with an empty ledger. The owner can claim an email by signing in with an existing passkey, requesting verification from **Manage account access**, and opening the link delivered to that address. Recovery links authorize a replacement passkey; the old passkeys and sessions are revoked only after replacement registration succeeds.

## Keeping it up to date

The files in `public/data/` are the original owner's seed data and shared reference data; they are not copied into a new account's portfolio. Locally, each additional account's private portfolio and prices live under `.data/users/<user-id>/`. On Cloudflare, per-user records live in D1's `user_dashboard_data` table. Back up and update each account's private data through the appropriate deployment/storage process.

**`portfolio.json`** holds your cash balance, trades, open items and order book.

- After you trade, add a line to `trades`. Use the amount ZiiDi actually charged or credited in `total`:

  ```json
  { "id": "T9", "date": "2026-10-14", "ticker": "UNGA", "side": "sell", "qty": 17, "price": 39.50, "total": 660.10 }
  ```

  Buys are `"side": "buy"` with `total` including fees. Sells are `"side": "sell"` with `total` after fees. Average-cost accounting is used, and realised results are tracked.
- Update `account.cash` to your new cash balance. The dashboard does not move cash for you.
- Change `assumptions` to set the exit fee, withholding tax and scenario shocks (they can also be edited on the page).

**`prices.json`** holds dated quote snapshots, plus 52-week ranges, six-month moves, dividend history, the index and exchange rates. RapidAPI is the preferred quote source when configured; MansaAPI remains a fallback. Snapshots retain the provider timestamp and source.

The local Node.js server seeds the owner's files into `DATA_DIR`; the Cloudflare Worker migrates them into the legacy-owner namespace in D1. In either case, the owner's refreshed prices are retained unless `public/data/prices.json` itself changes. New users receive an empty portfolio and shared stock reference metadata without the owner's holdings, watchlist, or quote history.

- **Refresh from the web:** once configured, *Refresh prices* requests one NSE stock-list snapshot from RapidAPI (`GET /stocks?limit=1000`) or, if RapidAPI is not configured, MansaAPI. The shared server-side quote cache lasts up to 30 minutes; only the signed-in account receives a saved snapshot. No web-page scraping is used. See *Honest status* below.

The dashboard opens with the latest dated quotes and requests an update automatically. An open, visible session checks again every 30 minutes. A Cloudflare Cron Trigger also captures a market snapshot at 17:15 Nairobi time on weekdays without requiring a signed-in user. A repeat observation for the same Nairobi quote date updates that session. Weekends, holidays and provider delays never generate synthetic observations. Each account can see its existing private snapshots plus the most recent 90 shared market dates. The history chart uses complete API observations; the Daily changes table compares share holdings or an individual ticker on adjacent saved dates, shows absolute and percentage changes, and leaves incomplete comparisons unavailable. Holdings use recorded trades through each date and exclude cash.

## Import an M-Pesa statement

The dashboard does not sign in to Safaricom or connect to a consumer transaction-history API. No officially documented, user-consented read/history API with verifiable authentication, authorization and terms was established for this change. The official [Safaricom developer portal](https://developer.safaricom.co.ke/) material retrievable during implementation did not document a consumer statement-history endpoint; its `/APIs` and `/Documentation` paths returned 404. This is not a claim that no such product exists. No M-Pesa API is called. Do not provide an M-Pesa PIN, password, session cookie or other Safaricom credentials to Ziidi Assist.

In **Records → M-Pesa statement import**, choose a CSV you obtained yourself and preview it before storing anything. Only this app-defined UTF-8 CSV format is accepted; Safaricom's native statement formats have not been verified and are not claimed to work. Columns may appear in any order, but the header must contain exactly these names:

```csv
transaction_id,date,description,amount,currency
QXY123456789,2026-10-12,"Transfer to broker",-500.00,KES
QXY987654321,2026-10-12,"Cash received",250.00,KES
```

Use a unique 1–80 character transaction ID made of letters, digits, `.`, `_` or `-`; a real calendar date in `YYYY-MM-DD`; a 1–200 character description; a nonzero signed KES amount between KSh 0.01 and KSh 100,000,000 with at most two decimals (debits negative, credits positive); and `KES`. The parser rejects malformed CSV, invalid dates/amounts/currencies, duplicate IDs in a file, files over 100 KB, and statements over 500 rows. Re-importing an identical transaction is idempotent; reusing an ID for different details is rejected.

Preview sends the CSV to the authenticated app service for validation and duplicate checking; the original file is not saved. After you explicitly confirm the import, only normalized transaction rows are retained in that account's private portfolio data. They remain unreconciled until you select a mapping. **Cash adjustment** applies the signed amount to the current portfolio cash balance. **Stock trade** requires you to choose the ticker, side, whole-share quantity and price; buys must be statement debits and sells credits, the amount must fit the entered trade after fees, and a sell cannot exceed shares held on that date. A stock-trade mapping adds a trade but does not change current cash, which is tracked separately. **Ignore** retains the imported row without changing the ledger. Nothing is mapped automatically. Delete all imported statement rows at any time from the same panel; that reverses their applied cash adjustments and removes trades created by those mappings. Imported rows are retained until you delete them.

## AI Assistance

Signed-in users can ask free-form questions about their portfolio. The Worker builds a compact KES summary from that user's saved records, including dated holdings changes, fees, cash and up to twelve positions. Cloudflare runs OpenAI’s gpt-oss-20b through the AI binding. The model has read-only context and takes no trading actions.

Enable the feature only on a confirmed Workers Free account by setting the D1 `app_meta` key `workers_ai_free_plan` to `enabled`. Remove the setting before changing the account to a paid plan. Cloudflare enforces its shared daily allowance on Free. The local server and offline HTML offer a separately labelled rule-based Portfolio guide.

## Other commands

```bash
npm run build     # bundle the React UI and rebuild the offline HTML
npm test          # calculations, charts, M-Pesa import, PWA cache/auth, isolation, server and build
node --check server.js && node --check worker.mjs
find public scripts test -type f -name '*.js' -print0 | xargs -0 -n1 node --check
npx wrangler deploy --dry-run  # bundle check only; does not deploy
```

Do not run `npm run db:apply` as part of local design or PWA validation; it applies D1 migrations remotely. A dry-run does not change Cloudflare resources.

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
  server.js                 tenant-aware passkey auth, private static files, API routes
  package.json              Node scripts and WebAuthn dependency
  .env.example              Market data and optional email adapter settings
  public/
    index.html              page structure
    css/styles.css          dashboard components, responsive layout and light/dark styling
    css/design-tokens.css   semantic colors, spacing, shape, density and colorblind tokens
    css/offline.css         standalone generic offline page
    icons/                  local Ziidi Assist PWA and brand icons
    manifest.webmanifest    install metadata and app icons
    offline.html            no-data offline state
    sw.js                   versioned, allowlisted offline shell
    js/calc.js              pure maths (also used by the tests)
    js/insights.js          rule-based analyst notes
    js/charts.js            SVG chart builders
    js/ai.js                on-device portfolio assistance
    js/app.js               loads data, renders every section
    data/portfolio.json     initial private data: trades, cash, open items, order book
    data/prices.json        initial quotes, ranges, dividends, index, FX
  scripts/
    market-data.js          validated quote adapters and shared cache logic
    node-market-cache.js    private, atomic file cache for the local Node server
    mpesa-import.js         shared CSV validation, idempotency and explicit reconciliation
    refresh-prices.js       local NSE quote refresh command
    build-standalone.js     bundles one-file dist/standalone.html
  test/                     node:test suites, including PWA cache and route checks
  migrations/
    0001_initial.sql        original D1 schema
    0002_multi_user.sql     tenant and email-token schema/backfill
  dist/standalone.html      pre-built single-file version
```

  UX findings and implementation boundaries are documented in `docs/UX_AUDIT.md`, `docs/DESIGN_SYSTEM.md`, and `docs/UX_DECISIONS.md`; the prioritized backlog is in `docs/NEXT_IMPROVEMENTS.md`. Ziidi Assist does not place or simulate trades, and this UI does not claim WCAG certification or measured performance budgets.

## Honest status

- **There is no tick-by-tick feed.** The dashboard uses dated snapshots and labels their source and provider timestamp. Automatic and manual refreshes reuse its shared cache for 30 minutes; when unavailable, a failed refresh leaves existing snapshots unchanged. The app does not poll public stock pages or infer that an old value is current.
- **M-Pesa transaction history is manual import only.** The official Safaricom developer material accessible during implementation did not verify a user-consented consumer history endpoint, its authentication/authorization contract or terms. The dashboard therefore does not call a Safaricom API or claim support for Safaricom's native statement CSV; it accepts only the documented CSV format above. No Safaricom credentials are requested or stored.
- **MansaAPI quotes:** the adapter uses the documented `GET https://mansaapi.com/api/v1/markets/exchanges/NSE/stocks?limit=200` endpoint and sends the key in the documented authorization header. It never puts the key in a URL. Mansa's current [pricing](https://mansaapi.com/pricing) describes a free tier of 100 authenticated API requests per day, resetting at midnight UTC; the app uses one centralized market-only cache shared across accounts for 30 minutes, so repeated account refreshes within that window do not consume another upstream request. The cache contains public quote data only, never a portfolio, account ID, or credential. Cloudflare archives market snapshots once per quote date and reads each account’s private portfolio separately.
- **RapidAPI NSE quotes:** when `RAPIDAPI_NSE_KEY` is configured, the adapter uses `GET https://nairobi-stock-exchange-nse.p.rapidapi.com/stocks?limit=1000` with `X-RapidAPI-Key` and `X-RapidAPI-Host` headers. The key stays server-side. It accepts the documented success envelope, numeric or string prices, and provider timestamps; absolute `change` is retained as a per-share move and converted to a percentage only against the implied prior close. Rows with missing or unusable prices are skipped; if no usable quotes remain, refresh fails and preserves the previous snapshot, while held stocks without a returned quote remain visibly estimated. Only the stock-list endpoint is used; history is Pro-only. Add a key on a $0 subscription and verify its plan/quota in RapidAPI; the app requests new quotes when the shared cache expires and a scheduled, automatic, or manual check runs. It does not call history endpoints or use a paid Actor.
- **Freshness and use:** Mansa says its data updates every 30 minutes during exchange market hours, and responses include `updated_at`. The dashboard preserves the provider timestamp, source and shared-cache timestamp; prices are snapshots, not tick-by-tick or guaranteed real-time data. Mansa's [licensing page](https://mansaapi.com/licensing) says displaying data inside a product's interface/features is display, permitted on any tier; redistributing raw feeds, exports or API responses requires Institutional. The app displays quotes in its interface and does not expose a quote API or raw feed export.
- **Schema smoke test:** both adapters validate quote rows and timestamps before saving. After adding a server-side key, run one signed-in refresh; if the provider returns a malformed response, refresh fails explicitly and leaves the account's previous snapshots unchanged. Do not use a query-string API key or expose the secret to the browser.
- **Provider boundary:** `scripts/market-data.js` is shared by the Node server and Worker. It retains existing price history, labels the source and provider/cache timestamps, and updates only the requesting user's stored prices. Errors from missing/invalid keys, upstream failures, invalid response shapes and exhausted provider quota are reported without replacing the previous snapshot.
- **Insights remain evidence-bound.** Rule-based notes cite portfolio records, dated price snapshots, and stated assumptions. AI Assistance uses the same dated portfolio evidence. External market context and professional research are not currently connected.
- **KPLC's quote was a session older** than the rest in the bundled 9 Oct snapshot. The dashboard flags this.
- **The NBV receipt (300 shares, KSh 382.55) is still unresolved.** It is listed under open items and shown as an analyst note until you find it in order history.
- **History is snapshot-based.** The interactive chart plots only dated snapshots in `prices.json`; it does not invent daily points between them. Add an authorized, timestamped snapshot to extend the line.
- **Not financial advice.** This is a personal tracking tool. Small NSE stocks can be thin, and the scenario figures are assumptions.

## Privacy

The Node.js server and Cloudflare Worker require a passkey session for the dashboard, account data JSON, and API endpoints. Only generic app branding and the data-free offline shell are public. Passkey public keys, counters, hashed one-time invitation/email tokens, and account data are stored in local `DATA_DIR` or Cloudflare D1; private keys remain with each passkey provider. M-Pesa statement rows are scoped to the signed-in user's portfolio; the original CSV is not retained and statement contents are not logged. Imported rows stay until deleted in the dashboard, which also reverses their mapped cash/trade effects. Email actions are rate-limited and token values are not logged or returned to the browser except as links sent to the intended address. The service worker uses an exact local-asset allowlist and does not cache `/data/`, `/api/`, `/auth/`, `/manage`, or the signed-in dashboard document. Keep the GitHub repository private because its seed data and generated standalone file contain the original owner's portfolio.

When a user asks AI Assistance, Cloudflare processes the question with a summary of that user's portfolio. Raw statements, account identifiers, contact details and passkey data are excluded from the generated summary. When `RAPIDAPI_NSE_KEY` or `MANSA_API_KEY` is configured, quote refresh requests go to the selected provider from the server only; user portfolios and credentials are never included in that request. The dashboard does not load third-party fonts or other visual assets.
