# P06 — Runtime Dependency Topology

**Classification:** direct-entrypoint and selected shared-module source map at `e0d2cee973fc933027eeb465134682b20607cb6f`. Not a complete transitive dependency inventory or deployed topology.

## Runtime shape

```mermaid
flowchart LR
  Web[Browser dashboard] -->|same-origin HTTP| Node[Node server.js]
  Web -->|same-origin HTTP| Main[Main Cloudflare worker.mjs]
  iOS[iOS app] -.->|worktree-only account API origin| Main
  iOS -.->|worktree-only public research origin| Central[Central Intelligence Worker]

  Node --> AuthN[Node auth and local session state]
  Node --> Files[Filesystem tenant data and cache]
  Main --> AuthW[D1 auth, sessions and tenant data]
  Main --> D1Main[Main Worker D1]
  Main --> Storage[Configured private document storage]
  Main --> AI[Optional Workers AI binding]
  Main --> Market[Shared market-data module]
  Node --> Market
  Market --> History[Shared market-history calculations]
  Node --> Calc[Shared deterministic calculation modules]
  Main --> Calc
  Central --> Research[Central research specialist modules]
  Central --> D1Central[Separate Central D1]
  Central --> Market
  Central --> History
  Main -->|scheduled HTTPS inbox pull| Central
```

Solid arrows describe committed source imports/routes and configured bindings, not verified deployment or traffic. Dashed iOS arrows are dirty worktree-only origin observations and are shown only as context; validate them against committed source before using them as baseline facts. The browser chooses the same-origin server that served its shell.

## Direct entrypoint dependencies

| Entry point | Direct dependency groups | Architectural role and boundary |
| --- | --- | --- |
| [`server.js`](../../../../server.js#L8) | Node `http`, `fs`, `path`, `crypto`; `@simplewebauthn/server`; shared `performance-ledger`, research, market-data, M-Pesa, document-desk, research-shell and private-document modules; `node-market-cache` | Adapts the shared domain logic to local files, process memory, Node request/response, injected email and market-fetch options. Exact current ledger and M-Pesa module bodies are worktree-only because those files were dirty at admission. |
| [`worker.mjs`](../../../../worker.mjs#L1) | WebAuthn package; mobile auth, portfolio assistant, order monitor, ledger, research, market-data, M-Pesa, issuer intelligence, document desk, research shell, private-document storage and research notifications | Adapts selected shared logic to Fetch `Request`/`Response`, D1, assets, optional AI/vector bindings, Worker `waitUntil`, and configured KV/R2-compatible storage. Current ledger/M-Pesa implementation details remain excluded from baseline claims. |
| [`central-intelligence/worker.mjs`](../../../../central-intelligence/worker.mjs#L1) | Central analysis, feed, source collector, indicators, questions, team, desk, event, logo, research modules; shared market-data, issuer-intelligence and public market-history code | Owns public research routes, scheduled public edition and its separate D1. Central `feed.mjs`, `lab.mjs` and `team.mjs` were dirty at admission; their current behavior is not a committed-baseline claim. |
| Browser dashboard | [`public/js/app.js`](../../../../public/js/app.js#L1275), [`calc.js`](../../../../public/js/calc.js), [`market-history.js`](../../../../public/js/market-history.js), same-origin HTTP routes | Uses deterministic client calculations and server capabilities learned from `/api/health`; standalone/fixture paths and hosted-server paths are distinct modes. |
| iOS application | SwiftUI views/state and embedded JavaScript calculation modules | Native presentation and local computation; some API origin and refresh changes were in the protected dirty worktree and are outside the commit baseline. |

## Reuse and coupling observations

- [`public/js/calc.js`](../../../../public/js/calc.js) and [`public/js/market-history.js`](../../../../public/js/market-history.js) are shared across browser/native-facing calculations and selected server-side research, portfolio-assistant, market-data and order-monitor modules. This is a useful deterministic reuse seam. It does not by itself prove equal outcomes if inputs, stored history, currencies or host adapters differ.
- Node and Worker import many of the same HTTP-independent domain modules, but each supplies its own loaders, writers, origin checks, cache/storage access and follow-up work. These callbacks are a portability seam and a frequent place for semantic drift.
- Central Intelligence reuses `scripts/issuer-intelligence.mjs` and shared market-history logic, but owns separate route orchestration, edition/history persistence and schedules. Sharing a collector does not make the Central and main Worker databases a single record owner.
- `scripts/mobile-auth.mjs` is Worker-specific at the checked entrypoint. `scripts/node-market-cache.js` is Node-specific. `scripts/research-shell.js` and `scripts/research/index.js` are shared read-oriented code.
- The manifest declares runtime dependencies `@simplewebauthn/server`, React and React DOM, with esbuild, Playwright and Wrangler in development dependencies. This is a manifest fact; unused/transitive package classification, lockfile provenance and vulnerability status were not assessed in this slice.

## Dependency and boundary risks

1. **Shared source with host-specific data:** route-level parity must compare input data, freshness/history enrichment and persistence, not just imported function names.
2. **Cross-runtime module compatibility:** Node CommonJS and Worker ESM load common `.js` modules through different module systems/toolchains. Their current successful operation is not inferred as a fresh build result here.
3. **Dynamic configuration:** bindings, secret availability, data namespace, vector adapter, email sender and source eligibility decide runtime capability; source imports do not mean the integration is configured.
4. **Shared calculations:** changing a browser-shared financial method may affect client and server results. Financial methodology needs deterministic fixtures and host-parity evidence in the implementation phase.
5. **Overlapping collection:** main and Central Workers both call issuer-intelligence collection with their own D1 bindings and schedules; no shared global request budget or ingestion idempotency is established by imports alone.
6. **Dirty files:** `central-intelligence/feed.mjs`, `lab.mjs`, `team.mjs`, `scripts/mpesa-import.js` and `scripts/performance-ledger.js` are current-worktree-only at admission. Inspect the Agent 3-reviewed committed versions before finalizing their import, capability or contract details.

## Coverage limits and next work

This maps direct imports for three servers and selected critical shared modules. It does not enumerate every internal import, static/browser asset dependency, package transitive edge, dynamically imported module, CI tool, secret binding, live provider, or executed call path. The next source slice should produce a module-level Node/Worker/central method and schema matrix, followed by calculation ownership and public/private data-flow diagrams. Runtime/package verification remains a separate authorized check.

No package install, build, test, API call, deployment, production access, provider invocation or Git operation was performed.
