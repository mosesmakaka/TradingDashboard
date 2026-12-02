# System Architecture — Source-Reconstructed

**Classification:** Static source/configuration reconstruction unless marked otherwise. Cloud deployments and current account bindings are not independently verified.

## Context

```mermaid
flowchart LR
  subgraph Apple[Apple client]
    SwiftUI[iOS SwiftUI app]
    Widget[WidgetKit quote widget]
    JSCore[JavaScriptCore adapter]
    Calc[public/js/calc.js + market-history.js]
    SwiftUI --> JSCore --> Calc
  end
  subgraph Web[Browser client]
    PWA[Vanilla JS shell + React overview bundle]
    SW[Service worker / offline assets]
    PWA --> SW
    PWA --> Calc
  end
  subgraph Local[Node local server]
    Node[server.js]
    Files[per-tenant files / local state]
    Node --> Files
  end
  subgraph Cloud[Cloudflare main worker]
    Main[worker.mjs]
    D1[(D1: dashboard/auth/ledger/research)]
    Assets[Workers assets]
    Main --> D1
    Main --> Assets
  end
  subgraph Research[Separate Central Intelligence worker]
    CI[central-intelligence/worker.mjs]
    CIDB[(separate D1 edition store)]
    CI --> CIDB
  end
  SwiftUI --> Main
  PWA --> Main
  PWA --> Node
  Main --> CI
```

The arrows show code/configured boundaries, not confirmed live network calls. `worker.mjs` and `server.js` are distinct implementations with overlapping route families; the iOS app includes native services and a JavaScriptCore adapter for shared calculations. The Central Intelligence worker is separately configured with a distinct D1 binding and public `/v1` API family.

## Major execution environments

1. **Browser/PWA:** `public/index.html`, `public/js/app.js`, feature modules (`calc.js`, `charts.js`, `insights.js`, `ai.js`), service worker and static `public/data` fixtures. `src/overview.jsx` is bundled to `public/js/overview.js` by esbuild; generated bundle is not treated as an independent source implementation.
2. **Node server:** `server.js` serves the authenticated app and API using tenant-local data files and process memory for sessions/challenges. It shares many `scripts/` modules with Worker runtime. Private document endpoints are disabled/fail-closed in the documented latest state because memory-only metadata is not durable.
3. **Main Cloudflare Worker:** `worker.mjs` routes auth, portfolio, prices, ledger, monitor, M-Pesa, private-document, document desk/research, and insights behavior. `wrangler.toml` describes D1, Workers AI, assets, and cron triggers; this is configuration evidence only.
4. **Central Intelligence Worker:** `central-intelligence/worker.mjs` reads/writes its separate edition D1, exposes public research endpoints, and schedules data collection. `central-intelligence/wrangler.toml` explicitly sets `CENTRAL_AI_ENABLED = "0"`; its AI team path falls back deterministically unless enabled and bound.
5. **Native iOS/WidgetKit:** SwiftUI application target and quote widget. Native source includes account/portfolio, research, market, records, document and connection views. `DashboardAdapter.js` evaluates the shared JavaScript calculation modules through JavaScriptCore. Historical release records document past physical-device verification, not current HEAD acceptance.

### Native primary/fallback request behavior

`AccountConnection.requestWithFallback()` retries three authenticated request paths against a hard-coded second `workers.dev` hostname: the two account data reads and an empty-body quote refresh. The session cookie is named `__Host-admin_session`, scoped to the primary host in Keychain restoration, and the Worker gates those routes behind session lookup. Under these source contracts, the primary host cookie is not available to the fallback hostname, so the authenticated fallback path cannot establish the same account session. The fallback deployment is not present in the checked Wrangler configuration and was not queried. Finding F-05 records this as an availability defect in the static design, not as data disclosure.

## Important request paths

### Portfolio calculations

Browser app → `public/js/calc.js` and `public/js/market-history.js`; native screens → `ios/ZiidiAssist/DashboardAdapter.js` → the same public JS calculation sources. Separate `scripts/performance-ledger.js` computes a date-range, event-based Modified Dietz series. Shared dashboard totals and ledger performance are related but distinct algorithms.

### Market quotes

`scripts/market-data.js` owns provider selection, response normalization, cache/freshness metadata and quote provenance. It is called by main Worker and Central Intelligence code. Historical P01 notes report RapidAPI NSE selected by the founder at a $0 plan with redistribution rights, but no runtime secret was present by name and live provider access was not verified. Local `public/data/prices.json` also exists as a fixture/demo path.

### Private documents

Authenticated route → `scripts/document-storage.js` storage abstraction → D1 metadata + configured object/KV storage, with client-held encryption-key reference. The private document route is fail-closed when durable backend configuration is missing. Migration `0006_private_documents.sql` is source-present, but migration application state is unknown. The schema's facts-to-document foreign key names only `document_id`; see finding F-02. Do not interpret that schema observation as a confirmed cross-tenant exposure.

### Portfolio question answering

Authenticated `POST /api/insights` → app-meta free-plan enable marker plus Worker AI binding check → tenant portfolio and price data → `portfolioEvidence()` → `generateAnswer()` → `@cf/openai/gpt-oss-20b`. This sends selected portfolio-derived evidence and the question to the Worker AI invocation if the live gate is enabled. No invocation was made. Main-worker live enablement and billing terms are not verified. Central Intelligence team inference is separately disabled by source configuration.

## Dependency boundaries

- Browser and native dashboard calculations share JavaScript source; native presentation and platform services are Swift.
- `server.js` and `worker.mjs` share domain modules but have separate persistence/auth adapters and duplicated orchestration. This creates a cross-runtime contract surface.
- Central Intelligence has its own Worker and D1. Public research data and private account data have different intended trust boundaries; production separation is unverified.
- React 19 is used for the overview island; the wider shell remains plain JS/CSS/HTML.
- `scripts/ai-adapter.js` supplies hosted-provider adapters for `scripts/briefing-engine.js`; source search did not establish that it is connected to user-facing portfolio insights. That portfolio route uses Workers AI directly.

## Runtime classification

| Component | Source evidence | Runtime/deployment evidence |
|---|---|---|
| iOS application + widget | Project/scheme/source files | Historical release docs; current build not established |
| Browser PWA | public source, manifest, service worker, build config | Prior browser CI run documented; not rerun here |
| Node server | `server.js`, shared modules | Local server runtime not started in this investigation |
| Main Worker + D1 | `worker.mjs`, `wrangler.toml`, migrations | Prior Wrangler dry-run documented; deployed resources/current bindings not checked |
| Central Intelligence Worker + D1 | separate source/config | Prior production rollout described in history; current deployment revision not checked |
| Market providers | Adapter/provider code | Provider account/key/live quotes not checked |
