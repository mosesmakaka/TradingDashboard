# P06 — Route and State Ownership

**Baseline:** committed source at `e0d2cee973fc933027eeb465134682b20607cb6f`. Claims dependent on dirty paths are labeled worktree-only. This is a source review, not a deployed API inventory.

## Runtime route ownership

| Capability | Node `server.js` | Main Worker `worker.mjs` | Central Intelligence Worker | Architectural observation |
| --- | --- | --- | --- | --- |
| Static dashboard/PWA | Serves `public/` | Serves bound `ASSETS` | No dashboard shell | Browser uses the backend that hosts its same-origin page. |
| Authentication | Local signup, passkey, recovery and session routes | Parallel route adapter plus mobile-auth module | None for public research routes; internal collection route uses a refresh token | Auth behavior is duplicated across Node and Worker; hosting one shell against each is not proof of parity. |
| Portfolio and prices | Reads/writes per-tenant JSON files | Reads/writes D1 `user_dashboard_data` rows keyed by user and data key | Does not own account portfolios | Node and Worker are different persistence implementations, not replicas with confirmed synchronization. |
| Market refresh | Calls shared `marketData.refresh` with Node cache and file callbacks | Calls shared refresh with Worker bindings and D1-backed data | Scheduled collection writes public research edition | Same market-data module does not establish one cache, schedule, or state owner. |
| Performance ledger | Mounts the imported ledger module at its declared prefix | Mounts the imported ledger module at its declared prefix | None | The shared module `scripts/performance-ledger.js` is dirty at admission, so its current prefix/handler are worktree evidence only; inspect the baseline revision before asserting exact committed routes. Runtime data loaders/writers differ regardless. |
| M-Pesa statement flow | Preview/import/reconcile/delete through shared import module | Same route family through shared import module | None | Route logic is similarly named, while account persistence and HTTP/error wrappers differ. `scripts/mpesa-import.js` is dirty at admission, so its current behavior is not baseline evidence. |
| Issuer monitoring | No matching monitor route or scheduled monitor handler found in the Node adapter | `/api/v1/monitor` plus scheduled delivery/evaluation | Supplies public market/news research as an input to main-worker jobs | Monitoring is a Worker-owned capability in checked source, not a demonstrated shared-service feature. |
| Issuer-intelligence snapshot | No matching route found in Node adapter | Public `GET /api/v1/issuer-intelligence` reads main D1; the main Worker's daily scheduled handler also calls `collectIntelligence` into that D1 | Central collection and historical public research use its separate D1; its inbox is pulled by the main Worker's alert sync | Two Workers run separate collection paths and own separate stores. The alert inbox is a narrow cross-store transfer; no canonical version or reconciliation policy is established by these configs. |
| Research and document desk | Mounts shared research, shell and document-desk modules | Mounts the same modules with Worker-specific loaders/bindings | Owns `/v1` public research, history, feed, search and answer routes | Similar names span distinct data domains and handlers; the Central API is not the main account API. |
| Private documents | Returns 503 for the private-document endpoint when `NODE_ENV` is `production`; non-production path uses its local adapter | Uses a configured durable-storage abstraction or fails closed | None | Source shows a deployment-mode split. Current object/KV bindings and availability are unknown. |
| Portfolio AI question | `POST /api/insights` returns 410 and directs the client to on-device AI | `POST /api/insights` checks the Worker AI binding and a D1 enable marker, then builds portfolio evidence and calls the Worker model | Public `/v1/answer` uses public edition evidence; its optional AI gate resides in dirty `team.mjs` at admission | Same user-facing concept maps to different product behavior by host. No inference or user result was observed. |

### Evidence anchors

- [Node auth and route adapter](../../../../server.js#L449) · [Node tenant data files](../../../../server.js#L408) · [Node API dispatch](../../../../server.js#L926) · [Node AI response](../../../../server.js#L1046)
- [Worker D1 session/data helpers](../../../../worker.mjs#L154) · [Worker tenant initialization](../../../../worker.mjs#L215) · [Worker API dispatch](../../../../worker.mjs#L817) · [Worker model gate](../../../../worker.mjs#L961)
- [Worker scheduled handler](../../../../worker.mjs#L769) · [research-alert sync call](../../../../worker.mjs#L775) · [fixed Central inbox origin](../../../../scripts/research-notifications.mjs#L3) · [Central Intelligence scheduled handler](../../../../central-intelligence/worker.mjs#L210)
- [Central Intelligence route dispatch](../../../../central-intelligence/worker.mjs#L216) · [Public answer route](../../../../central-intelligence/worker.mjs#L235)
- [Main D1 schema](../../../../migrations/0002_multi_user.sql#L24) · [session schema](../../../../migrations/0001_initial.sql#L38)
- **Dirty worktree only:** [Central answer AI gate](../../../../central-intelligence/team.mjs#L126), [M-Pesa shared module](../../../../scripts/mpesa-import.js) and [performance-ledger module](../../../../scripts/performance-ledger.js). Their current contents are not part of the recorded baseline.

## Data ownership boundaries

1. **Node account state:** the active tenant directory under `DATA_DIR` owns `portfolio.json` and `prices.json`; the adapter uses temporary files plus rename for writes. Process-local maps own active sessions/challenges. No synchronization mechanism to D1 appears in the checked Node adapter.
2. **Main Worker account state:** the `DB` binding owns `user_dashboard_data` and session records. Worker route helpers initialize a new user's portfolio and price rows and perform account-scoped reads/writes. The dashboard assets seed the legacy owner only when rows are absent; that source comment explicitly avoids overwriting existing account rows.
3. **Central research state:** a separately configured D1 binding stores the current edition and historical summaries. The checked Worker configuration does not bind this database to the main Worker. The public route design and separate binding do not prove deployed isolation or data rights.
4. **Static seed data:** `public/data/portfolio.json`, `prices.json` and document-desk assets are code/deployment assets used for initialization or fixture behavior, not a live synchronization channel.
5. **Calculation ownership:** browser and iOS embed shared JavaScript calculation modules, while Node and Worker invoke shared domain modules behind different persistence adapters. Shared source does not establish equivalent writes, timing, retries, or transaction semantics.

## Material mismatches and implications

- **Host-dependent AI behavior:** Node explicitly returns HTTP 410 for `/api/insights`; the Worker can call hosted AI only when its D1 marker and binding pass. Product copy or API consumers must not assume these backends provide one equivalent contract.
- **Separate account stores:** file-backed Node data and D1-backed Worker data do not have a source-level replication layer. The product cannot treat them as one failover pair without an explicit migration/synchronization design and consistency policy.
- **Worker-only monitoring:** `/api/v1/monitor` and its scheduled handler have no matching Node route in the inspected adapter. Moving traffic between these services can change available behavior.
- **Two public-research stores with one narrow source integration:** the main Worker collects issuer-intelligence data into its D1 and exposes a snapshot; Central Intelligence separately collects a public edition/history in its own D1. When APNs is configured and a research subscription exists, the main Worker's five-minute scheduled handler fetches a fixed Central Intelligence `/v1/inbox` URL, filters alerts and writes new items into the main D1 delivery queue. This is a source-level HTTPS integration, not a generic service binding or a complete provider-control plane. A canonical issuer/research source, cross-store reconciliation policy and effective freshness are not established. Deployment, reachability, quotas and delivery outcomes remain unverified.
- **No multi-cloud router:** these route and state boundaries show no source-level Azure integration or provider-neutral orchestration. A user intention that all servers act as one remains a target requirement, not a current repository property.

## Scope and next decisions

This matrix covers principal route families, not every method, status branch, schema field or caller. It did not enumerate CI/CD, live origins, secret bindings, deployment revisions, external-provider rights, request counts, transaction isolation under load, or cross-service latency. P02's route matrix remains a worktree lead until its committed version is reviewed against this baseline.

Before comparing target architectures, preserve these constraints derived from source and the founder's unification goal:

- The browser needs one app-facing origin/contract per active deployment; the native client currently has distinct account and public-research origins in dirty source, which must be checked at `HEAD` before becoming a baseline assumption.
- Private account state needs one declared owner or an explicit synchronization/conflict policy. File storage, main D1 and Central D1 are three source-visible stores with different responsibilities; treating them as one database would be unsafe.
- Public research, private portfolio context, and model inference require separate authorization, rights and retention rules. A provider's availability does not grant data-use permission.
- If independently hosted providers are combined concurrently, tasks need explicit ownership, bounded timeouts/cost/concurrency, idempotent writes and a visible partial-result policy. Current schedules and per-database leases do not provide a global quota or lock.
- One-service failure must preserve deterministic evidence and identify which data was stale/unavailable. No unverified runtime or failover assumption should be used to claim that all servers act as one product.

Next, produce a method/schema comparison for the overlapping auth, refresh, ledger, M-Pesa, research and document routes; identify each persistent table/file writer and its caller; then turn confirmed mismatches into owned architecture decisions. Do not repair parity or move data as part of this source investigation.
