# P06 — Source-Reconstructed Runtime Boundaries

**Evidence baseline:** committed source at `e0d2cee973fc933027eeb465134682b20607cb6f` unless a row explicitly identifies a dirty worktree dependency.
**Scope:** local source, package scripts, project configuration and checked deployment files. This is not a production topology observation.

## Source anchors

- [Package scripts and dependencies](../../../../package.json)
- [Main Worker configuration](../../../../wrangler.toml) · [main Worker entrypoint](../../../../worker.mjs#L768)
- [Main Worker D1 data helpers](../../../../worker.mjs#L154) · [account data initialization](../../../../worker.mjs#L215)
- [Node entrypoint](../../../../server.js#L903) · [Node process start](../../../../server.js#L1074) · [tenant file accessors](../../../../server.js#L408)
- [Central Intelligence configuration](../../../../central-intelligence/wrangler.toml) · [Worker entrypoint](../../../../central-intelligence/worker.mjs#L210) · [answer route](../../../../central-intelligence/worker.mjs#L235)
- [Browser shell script order](../../../../public/index.html#L404)
- [iOS application and widget targets](../../../../ios/ZiidiAssist.xcodeproj/project.pbxproj#L201) · [SwiftUI application entrypoint](../../../../ios/ZiidiAssist/ZiidiAssistApp.swift#L4)
- Worktree-only, dirty paths: [iOS account origin](../../../../ios/ZiidiAssist/Connection.swift#L9) · [iOS research origin](../../../../ios/ZiidiAssist/CentralResearchAPI.swift#L14) · [Central Intelligence AI gate](../../../../central-intelligence/team.mjs#L126). These do not prove the corresponding code at the recorded `HEAD`.

## Runtime map

```mermaid
flowchart LR
  subgraph Clients[Client surfaces]
    Browser[Browser PWA<br/>public/index.html]
    iOS[SwiftUI iPhone app + WidgetKit<br/>ZiidiAssist Xcode project]
  end
  subgraph AppServers[Account and portfolio service options]
    Node[Node server.js<br/>process + filesystem state]
    Main[Cloudflare worker.mjs<br/>D1 + static assets + optional AI binding]
  end
  subgraph Research[Public research service]
    CI[Central Intelligence Worker<br/>separate D1 + scheduled collection]
  end
  Browser -->|same-origin /api routes| Node
  Browser -->|same-origin /api routes| Main
  iOS -->|configured account origin| Main
  iOS -->|separate public research origin| CI
  CI -->|public inbox pulled by scheduled alert sync| Main
  Browser -. shared calculation sources .-> Calc[public/js/calc.js<br/>public/js/market-history.js]
  iOS -. JavaScriptCore adapter embeds shared calculations .-> Calc
```

Arrows describe source contracts and client configuration, not verified active network connections. The repository defines three server entrypoints: the Node server, the main Cloudflare Worker and the distinct Central Intelligence Worker. Their Wrangler files describe separate Worker deployments and separate D1 database identifiers. Their operational deployments, live traffic, aliases and failover relationship remain unverified. No checked Azure or other-cloud service binding makes these runtimes one multi-provider execution fabric.

The iPhone account/research and JavaScriptCore arrows are based on dirty worktree files (`Connection.swift`, `CentralResearchAPI.swift`, `Dashboard.swift` and `DashboardAdapter.js`); they are provisional worktree observations until their `HEAD` versions are reviewed. The browser's same-origin routing is based on the unmodified browser shell and backend request paths.

## Entry points and state boundaries

| Surface | Source/configuration evidence | State/dependency boundary | Evidence limit |
| --- | --- | --- | --- |
| Browser PWA | `public/index.html`; plain JavaScript shell loads `calc.js`, `insights.js`, `charts.js`, `market-history.js`, `ai.js`, generated `overview.js`, then `app.js`. `package.json` uses esbuild for the overview build. | Same-origin account routes are served by whichever backend hosts the app. PWA static assets and service worker are browser-owned. | A script tag or backend route does not establish a deployed origin, current cache, or user-observed behavior. |
| Node service | `package.json` defines `npm start` as `node server.js`; `server.js` exports `createServer` and also starts an HTTP server as a process. | Tenant data is file-backed under `DATA_DIR`; sessions and challenges are process memory; services share selected `scripts/` modules with Worker code. | A start script does not identify a production hosting target. No Node process was started in this investigation. |
| Main account Worker | Root `wrangler.toml` names `worker.mjs`, binds `DB` to the main D1 database, serves `public/` through `ASSETS`, declares `AI`, enables Workers assets and defines three cron expressions. `worker.mjs` exposes `fetch` and `scheduled` handlers. | Account/auth/portfolio/ledger/API orchestration and scheduled operations use Worker bindings/adapters. | Wrangler configuration is not proof of deployed bindings, account flags, live schedule execution or origin data. |
| Central Intelligence Worker | `central-intelligence/wrangler.toml` names `central-intelligence/worker.mjs`, binds a distinct D1 database, declares an `AI` binding and two cron expressions; checked `CENTRAL_AI_ENABLED` is `"0"`. | Public market-research editions/history are stored separately from main account data. The worker exposes public `/v1` routes, including `/v1/answer`, plus an internal indexing route with a separate authorization check. The answer route can return deterministic output; the optional AI enhancement is gated by configuration. | Checked configuration does not prove deployment, effective overrides, route availability or an inference call. `feed.mjs`, `lab.mjs` and `team.mjs` are dirty worktree files at this admission, so their current contents are not part of the committed baseline. |
| iOS application and widget | `ios/ZiidiAssist.xcodeproj/project.pbxproj` declares application and WidgetKit extension targets. `ZiidiAssistApp.swift` is the SwiftUI app entrypoint. `Dashboard.swift` evaluates bundled JavaScript resources; `DashboardAdapter.js` bridges native calls. | The app embeds selected shared calculation scripts; account connection and public research use distinct client API types/origins. App Group storage shares selected state with the widget. | Several Swift files and `DashboardAdapter.js` are dirty at admission. Current-worktree behavior is separate from the committed baseline. No build/device execution is claimed. |

## Shared modules do not unify the runtimes

`server.js` and `worker.mjs` import shared modules such as `scripts/market-data`, `scripts/research`, `scripts/performance-ledger`, M-Pesa import, document desk/research shell and document storage. They still have different HTTP adapters, identity/session state, persistence and host bindings. A shared import is not a shared database, queue, process, configuration or availability zone. Several imported paths (`scripts/performance-ledger.js` and `scripts/mpesa-import.js`) are dirty at admission; implementation claims about their present contents require a separately identified worktree scope.

The browser and native app include common JavaScript calculation sources, but the native presentation, account networking and local storage remain platform-specific. Their common input modules do not prove arithmetic or workflow parity; P02's financial and cross-platform findings remain open evidence.

## Architecture conclusions and open evidence

1. **Multiple deployable units are established by source/configuration.** The Node process and two Worker entrypoints are separate execution boundaries. Whether production operates all of them concurrently, and how traffic or failures are routed between them, is unknown.
2. **The main account backend is not configured as a multi-cloud router.** The checked main Worker file has D1, assets, AI and cron bindings; the Central Intelligence Worker has its own D1/cron configuration. No Azure resource or provider-neutral orchestration binding appears in these deployment files. This does not rule out untracked account configuration or external services.
3. **The two Cloudflare Workers have a source-level public-research boundary.** Main-worker alert synchronization imports a research-notification module and Central Intelligence exposes public routes. The exact deployed trust, latency, quota and failure coupling is unverified.
4. **Node and Worker route parity is a maintenance boundary.** Similar route families exist in two independently composed HTTP adapters. Shared domain modules reduce duplication but do not enforce route/schema/session equivalence. Detailed route-by-route reconstruction remains a P06 work package.
5. **Current worktree differs materially from the committed baseline.** The admission manifest records 51 unstaged paths. Architecture claims about those changed implementation files must carry a worktree qualifier until a reviewed checkpoint makes them part of a named commit.

## Next source traces

- Build an exact route/handler comparison for Node and Worker using the P02 route inventory, then verify every disputed branch at the committed source revision.
- Trace each native account and research origin from configuration to request construction; document only configured values, not live reachability.
- Map D1 ownership and write paths for the main and Central Intelligence schemas; identify common modules versus separate data stores.
- Trace all cross-worker calls and scheduled jobs to establish whether failure or quota coupling exists in source; keep any deployment conclusions pending until separately authorized live evidence exists.

This map advances P06 source reconstruction only. It does not choose a target architecture, authorize a migration, or claim runtime/deployment validation.
