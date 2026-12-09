# TD-P03 Architectural Acceptance Review

**PARTIALLY COMPLETE — final synthesis pending.** P01 is 15/15 reviewed with baseline verification incomplete. P02 is 44/44 reviewed in its overview and **46/46 outcomes recorded** in its detailed acceptance checklist at explicitly bounded scopes; its mission remains partially complete because detailed API schema/branch coverage and broader Swift/browser source review are still open. Criteria 15, 17–24 and 29–30 cover bounded API/provider investigation, calculation catalogue/checks/methodology, auth/security/privacy/AI, cost and accessibility; criteria 38–39 cover reference integrity and source-revision maturity. This does not close quantitative validation, current runtime, deployment or release evidence. [P01 scorecard](../../../agent/TD-P01_PROGRESS.md) · [P02 acceptance](../TD-P02/ACCEPTANCE_CHECKLIST.md) · [P03 handover](../TD-P02/P03_HANDOVER.md)

**P03 acceptance checkpoint (2026-12-09): 1/41 reviewed, 38 partial, 2 pending.** Partial criteria are still open and do not count as accepted gates.

The founder's architecture diagram proposes a modular financial core behind API and identity boundaries, with service extraction when justified. The stream-efficiency diagram proposes shared public market ingestion and caching. Both are candidate designs. Their labels do not establish deployed modules, service boundaries or measured savings.

## Opening evidence and hypotheses

Copilot fetched the repository before the opening checkpoint. The clean baseline was d398b82 on codex/td-p02-lifecycle, synced with its upstream and 40 commits ahead of origin/main with zero behind.

- **Account transport.** The P02 checkpoint d398b82 removes the iPhone's retry to a second account origin. The underlying architectural problem was a mismatch between hostname-bound identity and a client-side availability promise. Treat device regression verification as open and keep identity and availability coupled in future design reviews.
- **Public market ingestion.** Both Workers call the shared market module. Its cache and refresh lease use the caller's D1 binding. The two checked-in Wrangler configurations name separate databases, so code reuse alone cannot establish one shared acquisition across deployments. Verify binding topology, then compare upstream request counts, quote age and failure rates under cold cache, warm cache and concurrent refresh. Stratify by provider and Worker. [Market module](../../../../scripts/market-data.js) · [Main Worker](../../../../worker.mjs) · [Central Intelligence Worker](../../../../central-intelligence/worker.mjs)
- **Decision for this checkpoint.** Start by testing the public-data boundary and existing cache before scoring service extraction. Evidence needed includes shared refresh behavior, source freshness and a realistic cost envelope. Account writes remain outside the public-research pilot. The opening checkpoint made no production changes.

## Market acquisition and failure boundaries

The main Worker calls market capture from its market schedule and from authenticated quote refresh. Scheduled capture precedes the monitor tick, so a thrown capture error stops that invocation before the tick. Central Intelligence attempts capture during full collection, records a quote-capture issue on failure, and still attempts to read its own saved archive. Both workers derive market history from their own configured D1 binding.

A valid provider cache entry is reusable for 30 minutes from fetch time. That window measures cache age rather than the age of the provider's observation. A process-local in-flight map coalesces work by provider and cache scope. D1 adds a 20-second lease within each database. A competing request polls up to 40 times at 250 ms intervals and can return `MARKET_REFRESH_IN_PROGRESS` if no valid entry appears. The provider request has a 10-second abort timeout. Separate databases have separate leases. Simultaneous cold misses with the same provider configured in both deployments can therefore issue independent upstream calls. This is a source-derived possibility, not a measured production rate.

Local verification on 2026-12-05: `node --test test/market-data.test.js` passed 8/8. The fixtures cover cache reuse, normalized prices, D1 archive merges with tenant data, and preservation of saved snapshots after missing credentials or quota failures. They do not establish deduplication between two deployed Workers. A controlled next experiment should count upstream calls and compare archive freshness for one versus two independent D1 bindings under the same burst and provider delay.

## Controlled market refresh experiment

Run `node docs/engineering/investigations/TD-P03/experiments/market-refresh.cjs` from the repository root with Node and `node:sqlite`. Eight concurrent captures used distinct binding wrappers, a fixed quote timestamp and a fake provider with a 75 ms delay. Distinct wrappers bypass the shared process-local in-flight map, allowing the SQLite implementation of the D1 lease to determine coordination.

| Independent stores | Cold provider calls | Cold cache hits | Additional warm provider calls | Archive rows per store |
| --- | ---: | ---: | ---: | --- |
| 1 | 1 | 7 | 0 | 1 |
| 2 | 2 | 6 | 0 | 1, 1 |

Both scenarios preserved the same synthetic source timestamp. The experiment demonstrates the lease's database scope under these inputs. It does not measure Cloudflare scheduling, replication, tail latency, quota savings, or production freshness. It exercised successful fetches only. Treat the choice of eight captures and a 75 ms delay as experiment settings, not workload estimates.

## Market refresh capacity scenarios

These are planning scenarios, with one provider selected per store, successful refreshes, a 30-minute cache and no early invalidation. The paced case assumes one successful refresh at each half-hour boundary; idle buckets make zero calls. A blocked or failed provider can break this model because a failed refresh does not populate the cache.

| Demand scenario | One cache and lease | Two independent caches and leases |
| --- | ---: | ---: |
| Eight concurrent cold captures, both stores active when split | 1 provider call | 2 provider calls |
| Eight concurrent warm captures | 0 additional provider calls | 0 additional provider calls |
| 24 hours paced at one refresh per half hour per store | 48 provider calls | 96 provider calls |

The cold and warm cases were checked with the local experiment. The paced scenario is arithmetic for comparing designs and does not model actual cron or traffic. If both stores use the same provider account, their calls can contribute to one quota; separate credentials and plan terms require verification. No current entitlement or billing claim is made.

Warm refresh still has a database cost. Under a stable valid cache, `captureMarketDay` reads the provider cache twice and attempts two archive upserts, first for the previous cached snapshot and then for the selected snapshot. The conditional upsert can leave the row unchanged. A signed-in Worker refresh also reads the account price record and selects up to 90 shared archive rows before merging them into the response. For 1,000 warm account refreshes, this path alone implies 4,000 SELECT statements, 2,000 archive upsert attempts, and up to 90,000 archive rows returned. Those are source-level operation counts. They exclude authentication, monitor work, cold-lease polling and storage billing.

The candidate breakpoint is whichever budget is exhausted first: provider request quota, D1 work under refresh bursts, or the acceptable quote age. The 30-minute cache limits successful acquisition frequency per store under steady demand, while each account refresh can still repeat D1 and response assembly work. Before choosing shared ingestion, measure calls and provider account limits, rows read and changed, and source timestamp age separately from cache age. Coordination should be evaluated against the current shared module and two runtime bindings.

## Cross-workload capacity envelope

The P02 usage baseline assumes eight Worker-handled requests per daily user session and counts 386 scheduled invocations per day. For U hypothetical daily sessions, that model gives `8U + 386` Worker invocations/day. This is an assumption-driven scenario, not an observed traffic forecast; retries, inactive sessions, task routes and provider failures are outside that coefficient. See [P02 resource and cost baseline](../TD-P02/RESOURCE_AND_COST_BASELINE.md).

For W warm calls to `marketData.refresh` against a stable valid cache, the inspected source gives approximately `4W` D1 SELECT statements, `2W` archive upsert attempts and at most `90W` archived rows selected for response assembly. These are statement and row-return counts, not D1 billed-row counts, provider API calls or measured latency. The two Workers' caches remain independent. This is not a full `/api/refresh` request budget: the Worker route also resolves the session and tenant, initializes data, then schedules a post-response archive read and monitor work. Those wrapper and asynchronous operations need separate counts. Separately, the performance-ledger path caps stored ledger entries at 5,000, the updated serialized ledger at 512 KiB, opening/checkpoint holdings maps at 500 symbols and incoming endpoint bodies at 32 KiB. These are explicit input/storage boundaries, not demonstrated throughput limits.

For a selected measurement window, a cap for this warm `marketData.refresh` path can be calculated as `W_limit = min(floor(S/4), floor(A/2), floor(R/90), H)`, where S is the approved SELECT-operation budget, A the archive-upsert-attempt budget, R the permitted archive-row-return budget and H the HTTP-request budget for that same window. These are locally chosen path budgets, not provider limits. Do not treat the result as a `/api/refresh` endpoint-wide cap until session, tenant, archive and monitor operations are included. Do not substitute a provider's D1 rows-read or rows-written quota without measuring the actual SQL scan and write counts. Cold cache misses, per-provider account quotas, retries, different query plans and source observation age remain separate constraints. No numerical cap is established until the deployed plan, actual route mix, query rows and freshness requirement are verified.

## Cost and sustainability evidence limits

The P02 baseline records configured Cloudflare resources, checked schedules and hypothetical request/data tiers. It does not contain invoice totals or verified billable usage: billing endpoints returned permission errors, and a zero-event observability result was not an activity or billing measure. This P03 pass adds source-operation ratios for warm refresh and a hypothetical per-session request equation; neither predicts actual spend. Provider entitlements and redistribution terms remain separate eligibility gates, and Azure Student remains proposal-only.

The P02 cost baseline, Azure proposal and P03 records inspected here contain no energy, compute-carbon, region-level emissions or environmental lifecycle measurements. Financial cost has scenario inputs but lacks actual route mix, CPU, D1 row scans/writes, archive growth, provider billing and AI usage. Therefore the project cannot yet compare environmental or fully loaded provider sustainability, declare an operating cost, or establish a safe production tier. Gather observed per-route resource counts, data retention/growth and eligible provider invoices first; keep cost limits as explicit admission budgets until those readings exist. Evidence: [P02 resource and cost baseline](../TD-P02/RESOURCE_AND_COST_BASELINE.md), [P02 Azure proposal](../TD-P02/AZURE_SECONDARY_CLOUD_PLAN.md) and [P03 capacity envelope](#cross-workload-capacity-envelope).

## Public market acquisition alternatives

Scope: provider acquisition and distribution of normalized public quotes. This is a proposed decision for the market slice. The account Worker remains the authority for private data. A design is eligible only if public research jobs cannot read or write private account state, source identity and observation time survive distribution, and consumers can detect stale or missing snapshots. Moving acquisition also requires verified provider permission to redistribute and an operating cost within the founder's approved budget.

| Option | Tenant boundary | Provider demand in paced model | Failure and operating trade-off | Disposition |
| --- | --- | ---: | --- | --- |
| A. Keep independent acquisition and stores | Existing separation retained | 96/day across two active stores | Independent refresh and recovery; duplicated calls where schedules overlap; fewest new components | Retain as current baseline |
| B. One acquisition owner publishes immutable public snapshots to independent consumers | Eligible with a public-only payload and scoped publishing permissions | 48/day, plus distribution work | One acquisition failure can affect both consumers; their last accepted snapshots can remain available with explicit age | Candidate for a bounded pilot |
| C. Give the research Worker the main account D1 binding to reuse its cache | Fails the tenant boundary because the binding grants database access beyond public quotes | 48/day when coordinated through one binding | Shared account database and quote failure domain | Exclude this direct-binding variant |

### Sensitivity and decision evidence

The 48-call spread applies to the specific paced scenario. For a common provider and observation specification, avoided calls depend on overlap between acquisition windows. If the deployments rarely need the same snapshots or their entitlements require different feeds, the savings fall and A can remain preferable. If they often need the same snapshots and provider quota is tight, B gains value. Assess publication cost and lag against saved upstream calls and the tolerated observation age. Treat provider restrictions, a private-data boundary violation, or missed freshness requirements as disqualifiers regardless of cost.

For B, the first pilot can replay a sanitized public fixture beside the current path. Compare counts, snapshot identity, observation age and publisher-to-consumer lag. Exercise a publisher outage and out-of-order delivery locally. Publish a complete version in one visible operation. A consuming store should retain its latest accepted snapshot with its original observation time and decline regressions. Track observation time, acquisition cache time and delivery time separately. An incomplete publication or failed fetch should leave the last accepted version available with its actual age. Independent stores can consume concurrently, while one owner supplies each feed. Expose status and freshness through existing public interfaces; production cutover and provider selection remain undecided.

## Public snapshot pilot verification

Run against synthetic public quote fixtures through a publisher and two independent local consumer stores. The isolated replay passed all eight scenarios with `node --test docs/engineering/investigations/TD-P03/experiments/public-snapshot-replay.cjs`. Its 60-second threshold is a fixture value. The replay uses synchronous SQLite with separate stores and rolls back an injected interruption. It also checks staggered delivery, same-version conflicts and restart persistence. The two consumer transactions commit independently. It does not simulate process crashes, network transport, concurrent database writers or real feed coverage.

| Scenario | Observable behavior | Local acceptance condition |
| --- | --- | --- |
| Publisher stops after preparing a new version | Both consumers may still return the previous version | Zero partial payloads visible; version and observation time remain unchanged |
| Publisher unavailable after a valid snapshot | Consumers retain the last accepted snapshot and report its age | Retained data is labelled stale once the configured source-age threshold is exceeded; no synthetic replacement |
| Publisher unavailable before any snapshot | Consumers expose an explicit unavailable state | Zero quotes returned as current |
| Duplicate, out-of-order, or conflicting delivery | Consumers deduplicate retransmissions and retain the newest accepted version | Duplicate does not change state; older data cannot regress it; same version with different content is rejected |
| Publication carries a fresh delivery time for an old observation | Consumer measures observation age independently | Delivery and cache timestamps cannot clear stale status |
| Unexpected fields or unsupported schema version | Consumer rejects the snapshot before making it visible | Public schema allowlist and version check reject the payload; previous accepted state is preserved |
| Consumer restarts after accepting a version | Consumer recovers its accepted version from persistent storage | Restart preserves version, quote age and rejection of older versions |
| Two consumers receive the same complete version | Both expose equivalent public observations | Same version, provenance, source timestamp and content digest; each consumer records its own receipt time |

The pilot should record upstream calls per successful publication, publication-to-consumer lag, source observation age, and accepted, duplicate and rejected deliveries. Use a fixed clock in local scenarios. Distinguish a complete publication from coverage of the expected ticker universe. Carry provider and feed identity, normalization version, currency, exchange context and any per-quote observation timestamps. Set operational coverage, latency and age budgets after measuring the current feed cadence, publication and consumption delays and the provider's entitlement. The zero-tolerance criteria in the table apply immediately in the local pilot.

### Migration work packages for this slice

1. **Baseline.** Instrument counts and timestamps at acquisition and acceptance boundaries. Compare warm and cold behavior without logging payloads. Exit with a measured reference for each existing consumer.
2. **Local replay.** Define a versioned public snapshot envelope. Exercise the table above with synthetic data, including an independently stale observation and an interrupted publication. Exit with reproducible results.
3. **Shadow evaluation.** Subject to verified provider terms and operating eligibility, replay a public feed beside the incumbent path. Compare freshness, completeness and cost with the baseline. Independent consumers keep their existing serving path during evaluation.
4. **Controlled adoption.** Change one consumer only after the pilot meets the budgets and passes boundary checks. Use its existing read path as the rollback while validating the second consumer. Acquisition authority remains a deployment decision.

## Data ownership and consistency

This map describes the checked-in source and configuration. It does not establish deployed bindings, migration state, or retention policy.

| Data boundary | Authority and consumers | Consistency requirement |
| --- | --- | --- |
| Connected account identity and portfolio | Main Worker session resolves tenant identity. D1 stores the account portfolio under `(user_id, key)`. Browser and connected iPhone read views assembled for that session. | Keep mutations within the authenticated tenant. The portfolio update compares the prior serialized value and returns 409 on conflict. A retry should reload and reapply the intended operation rather than overwrite newer state. |
| Node compatibility storage | The Node runtime serves its own account files through the Node adapter. No cross-runtime portfolio replication protocol is established in the inspected paths. | Establish which runtime owns writes for a deployment before treating them as interchangeable account endpoints. |
| Public provider observations and cache | Provider observations are normalized by the shared market module. Each configured Worker D1 holds its own cache and archive. Account price responses can combine saved account state with public observations. | Preserve source identity and observation time. Market snapshots can propagate asynchronously and may be stale. Public publication grants no ability to mutate a portfolio or query a private account table. |
| Central Intelligence edition | The research Worker produces a derived edition and a daily summary in its own D1. The iPhone retains a local edition cache for reading. | The Worker submits the current edition and historical summary in one D1 batch. Conditional updates compare collection timestamps and allow equality. Collection time is not the quote observation time, and this timestamp predicate does not implement the pilot's stricter same-version conflict rule. |
| On-device personal ledger | The iPhone personal ledger is stored in Application Support using atomic file replacement and complete file protection. It is an independent source of portfolio entries in personal mode. | Treat device-local and connected portfolio records as separate ownership modes. An import or future sync needs explicit identity, conflict and recovery semantics. |

A connected portfolio view can combine inputs from different moments. The two account GETs and the public history merge do not expose one shared revision across portfolio and quotes. For reconciliation and valuation, carry the account revision and quote observation time as separate evidence. A public snapshot version should identify the quotes used in a calculation without becoming the version of the account itself.

Evidence: [main Worker portfolio storage](../../../../worker.mjs), [Node account adapter](../../../../server.js), [market archive merge](../../../../scripts/market-data.js), [edition writer](../../../../central-intelligence/worker.mjs), [native connection](../../../../ios/ZiidiAssist/Connection.swift), [native personal ledger](../../../../ios/ZiidiAssist/Dashboard.swift), and [P02 tenancy audit](../TD-P02/DATABASE_AND_TENANT_AUDIT.md).

## Concurrency controls and limits

| Concurrent path | Source-level control | Residual risk or limit |
| --- | --- | --- |
| Cloudflare account portfolio mutations | `savePortfolio` updates only when the stored JSON still matches the value read by the request; a loser receives HTTP 409. | The compare-and-swap covers the whole portfolio record, so separate concurrent edits can conflict. The caller must reload and reapply its intent; deployed conflict rates and retry behavior are unknown. |
| Market cache refresh | A process-local in-flight map coalesces matching work, and a 20-second D1 lease coordinates callers sharing one database. The local replay observed one cold provider call for one store and two calls for two stores. | Independent Worker databases do not coordinate. The replay does not establish Cloudflare placement, overlapping cron outcomes, or provider freshness under deployment load. |
| Broker order imports | The import path batches updates; the D1 trigger rejects non-increasing timestamps, terminal-order rewrites and fill regressions. A racing update that violates the rule returns 409. | Trigger behavior is source/migration evidence only; applied production migration state and conflict recovery are unverified. |
| Node file-backed ledger writes | The handler reads the current portfolio and uses a temporary file plus atomic rename. Its synchronous read/append/write segment serializes within one Node process. | The helper has no version check or cross-process lock. If multiple processes share one data directory, concurrent stale reads could be followed by last-writer-wins replacement. No such deployment or lost update is established here. |

These controls reduce specific races but do not establish end-to-end single-writer semantics across the Cloudflare, Node, iPhone personal-ledger and separate public-research stores. Review deployed bindings, process count and schedule overlap, then replay simultaneous portfolio writes, order revisions and market refreshes against the intended topology before claiming production concurrency safety. Evidence: [portfolio compare-and-swap](../../../../worker.mjs), [market cache and lease](../../../../scripts/market-data.js), [order import](../../../../scripts/order-monitor.mjs), [order revision trigger](../../../../migrations/0003_order_monitor.sql) and [Node portfolio file adapter](../../../../server.js).

## Failure propagation paths

| Failure origin | Current source behavior | Architectural consequence or unverified boundary |
| --- | --- | --- |
| Main Worker market schedule | When market data is configured, the market cron awaits quote capture, archive merge and then `monitor.monitorTick` without a local catch around capture. A capture exception exits before the monitor tick. | Quote acquisition and order monitoring share one scheduled invocation; deployed retry behavior and skipped-tick recovery are not verified. If market data is unconfigured, this branch is skipped. |
| Central Intelligence quote/issuer collection | Within a full collection, quote-capture failure is recorded in `lastFullIssues`; the Worker still attempts to read its archive. Archive failure records a separate issue and retains the prior report when available. Issuer-index failure retains prior issuer data. | These are local stage fallbacks, not a guarantee that the whole collection completes: other collection stages have separate failure paths. A partial edition can remain useful, but consumers must inspect per-source status and `lastCompleteFullAt`; collection time alone does not establish complete freshness. |
| Browser quote refresh | The page replaces in-memory prices only after a successful response. On request failure it shows saved values and the error status; a first data-load failure instead hides the dashboard behind a load error. | Warm-session resilience is better than cold-start resilience. No browser fault-injection or offline recovery measurement was run here. |
| Private document object/metadata writes | Upload writes to the document storage backend before D1 metadata; deletion removes the stored object before D1 metadata. There is no shared transaction across those stores. | An interrupted operation can leave an orphaned object or metadata pointing to a missing object. This is a source-derived possibility, not a confirmed incident. |

These traces identify distinct fallback policies and partial-failure boundaries; they do not establish user-visible reliability or automatic recovery in production. Controlled fault injection should interrupt each boundary, then verify the retained data, user status, retry safety and recovery path. Evidence: [main Worker schedule](../../../../worker.mjs), [Central Intelligence collection](../../../../central-intelligence/worker.mjs), [browser quote refresh](../../../../public/js/app.js) and [document storage](../../../../scripts/document-storage.js).

## Financial computation placement and complexity

The browser and iPhone use the shared JavaScript position engine for average cost, holdings valuation and related figures. The iPhone loads it into JavaScriptCore with its native adapter. The performance API uses a separate JavaScript ledger engine behind both Node and Worker handlers. It replays entries, trades and reconciled cash from an opening statement, values holdings in minor units, and requires priced endpoints for its Modified Dietz result. The dashboard can estimate missing prices from last trades. These are distinct calculation contracts, so a displayed dashboard value cannot stand in for the ledger endpoint valuation.

Shared engine code does not make input contracts identical. At the P02 checkpoint, F-12 found that iPhone quote normalization derived absolute change from percentage-only quotes while the browser could omit those holdings from daily change; F-19 found that web history could accept a timestamped stale mark rejected by daily comparisons. Those findings describe the earlier source revision. The post-baseline delta includes `ec78415` (shared quote-change normalization) and `d766668` (reject timestamped out-of-session marks in history); at current HEAD, `buildPositions` normalizes quote changes and both history and daily comparisons use `priceForSession`. Quotes with no observation timestamp remain usable, so their true age cannot be established. Snapshot selection also still differs: web history includes the two provider sources, while the iPhone adapter additionally includes personal-ledger and synthetic sources. These source corrections do not prove runtime rollout or end-to-end parity. Preserve unit, currency, rounding, date and source-age semantics at the adapter boundary. The remaining differential fixture should feed the same normalized trade and quote values to both clients and assert numeric output and evidence status.

| Path | Source-derived work | Measurement focus |
| --- | --- | --- |
| Current positions | For T trades and H surviving holdings, `buildPositions` sorts and replays trades, then sorts result rows: O(T log T + H log H). For each holding without a numeric quote, `lastTradePrice` filters all T trades and sorts its matches, adding up to O(T + T log T) per fallback holding. Worst case: O(T log T + H·T log T + H log H). | Separate priced and missing-quote inputs. Count fallback scans as holding count grows. |
| Web historical value series | For S snapshots, each selected date filters T trades and rebuilds positions. Complete quotes give O(S log S + S(T log T + H log H)). With up to M missing quote marks among H active holdings on a snapshot, the worst case adds O(S·M·T log T); this fallback still runs before the row is rejected for incomplete date coverage. | Vary trade and snapshot counts independently, then vary missing-mark count. Compare with a one-pass replay only after matching same-date ordering, source selection, missing marks and estimated-value rules. |
| Daily comparison | For T trades, S ascending snapshots and at most H active holdings per snapshot, sort trades once, advance one cursor over all trades, and visit active holdings: O(T log T + S·H). A single-symbol comparison avoids the portfolio holding loop and is O(T log T + S). | Compare coverage and quote-date rejection as well as time. |
| Performance ledger | For N ledger entries, X trades, R imports, P price snapshots with Q quote records, E scheduled events, D selected dates, C checkpoint events and at most H active, opening or checkpoint holdings: index construction is O(N + X + R + P + Q + H); sorting dates and per-date events is bounded by O(D log D + E log E); event replay, checkpoint comparisons and valuation are O(E + C·H + D·H). Expected Map/Set operations are treated as O(1). | Separate quote indexing, event ordering, replay, valuation and response assembly. Track cold execution independently of warm runs. |

For `append`, existing-ID lookup and active-entry checks scan the ledger, and the serialized-size guard measures the updated record set; work is O(N + R + B + K log K), where B is serialized ledger bytes, R imported receipts searched, and K holdings in a normalized opening/checkpoint entry. The code caps the ledger at 5,000 entries, stored data at 512 KiB and each such holdings map at 500 symbols. These are source-derived bounds, not measurements. They omit runtime-specific database, JSON parsing, allocation, garbage collection and network costs. No device or production bottleneck is established by this analysis. Evidence: [shared calculator](../../../../public/js/calc.js), [native runtime adapter](../../../../ios/ZiidiAssist/Dashboard.swift), [ledger engine](../../../../scripts/performance-ledger.js), [session normalizer](../../../../public/js/market-history.js) and [P02 cross-platform evidence](../TD-P02/CROSS_PLATFORM_CONSISTENCY.md).

### Local financial history benchmark

Run `node docs/engineering/investigations/TD-P03/experiments/history-scaling.cjs`. One run used Node 24.22.3 on macOS x86-64. The fixture has ten holdings, buy-only trades accumulated by the first snapshot, and complete dated quotes. Before timing, both functions matched an independent expected holding value on every date. After ten warm-up calls per function, 21 samples averaged five calls each, alternating which function ran first. The table shows median milliseconds per call.

| Trades | Snapshots | Historical value series | Daily comparison |
| ---: | ---: | ---: | ---: |
| 250 | 30 | 4.366 | 1.137 |
| 250 | 90 | 9.285 | 1.951 |
| 2,500 | 30 | 27.004 | 1.712 |
| 2,500 | 90 | 56.964 | 1.741 |

The largest history case took about 57 ms locally. This supports investigating repeated position rebuilds for longer histories. The parity assertion covers date and gross holdings value on this fixture. The functions return different outputs and apply different coverage rules, so these timings do not establish that one can replace the other. The benchmark excludes sells, missing or stale quotes, rendered charts, network calls and iPhone execution. Single-run medians are descriptive rather than service thresholds.

### Browser and native profiling gaps

The following are source-derived candidates, not measured bottlenecks:

| Path | Candidate work | Why it merits measurement |
| --- | --- | --- |
| Browser full refresh | `renderAll` rebuilds the model, including historical valuation, then redraws all dashboard sections. `heroChart` separately normalizes market snapshots and rebuilds latest positions to describe quote coverage. Startup also calls `buildModel` immediately before `renderAll`, which builds it again. | A quote update can trigger calculation and DOM/SVG work together. The startup path repeats model construction, but the impact is unmeasured. The history benchmark isolates only two calculation functions. |
| Browser chart refresh | Resize is debounced by 150 ms, then `renderCharts` redraws six chart sections. The history-range control calls `heroChart` directly; that path also scans snapshots and rebuilds latest positions before drawing the selected points. | Repeated viewport changes and a long history can spend time in both chart preparation and SVG generation. No browser trace or dropped-frame measurement is recorded. |
| iPhone model load | `Dashboard.load` creates a JavaScriptCore context, evaluates three bundled scripts, parses input JSON in the adapter, computes the dashboard model, serializes it to JSON and decodes that JSON into Swift models. The adapter normalizes history for instruments, market snapshots and radar analysis. | This is an end-to-end local calculation/bridge path, but no Instruments trace separates JavaScript execution, JSON conversion and SwiftUI rendering. |

No browser or iPhone performance measurements appear in the reviewed evidence. To establish a bottleneck, profile identical deterministic inputs across clients: include the repository's representative data plus labelled scale cases at 250 and 2,500 trades, 30, 90 and 365 snapshots, 10 and 100 holdings where the data contract permits, and complete, missing or out-of-session quotes. Record input sizes and device/browser/OS versions. In the browser, separately time cold startup through first rendered frame, a full `renderAll` after quote refresh, `heroChart` on history-range change, and debounced `renderCharts` on resize; collect p50/p95 duration, long tasks and interaction/frame responsiveness so DOM painting is represented. On iPhone, use Instruments signposts for `Dashboard.load` from JSON input through JavaScriptCore and Swift decoding to first SwiftUI presentation; also measure connected-account reload and personal-ledger model update, with visible frame responsiveness. Include cold and repeated runs, and keep network wait time separate from local computation. Do not present synthetic results as customer workload or a release threshold.

Evidence: [browser render and refresh paths](../../../../public/js/app.js), [JavaScriptCore model bridge](../../../../ios/ZiidiAssist/Dashboard.swift), [native dashboard adapter](../../../../ios/ZiidiAssist/DashboardAdapter.js) and [shared position/history engine](../../../../public/js/calc.js). Criterion 10 remains **Partial** until representative browser and iPhone measurements are recorded and the remaining backend/database paths have an end-to-end latency baseline.

## Context-aware updates on web and iPhone

### Current paths

- The connected browser schedules quote checks only when health reports refresh available. It wakes once a minute and on visibility and online events, but checks its due time and suppresses overlapping requests. It uses POST to request backend quote refresh and updates the in-memory price data on success. Its failure path shows saved values. The timed path does not reload the portfolio, and an initial load failure has no equivalent last successful in-memory view.
- The connected iPhone reloads saved portfolio and prices on return from background when the account is ready. Explicit refresh asks the provider path for updated quotes; the quote polling helper has no caller in the Swift tree. The edition loader separately coalesces in-flight requests and can retain an earlier decoded public edition. The personal ledger and connected account have separate ownership.
- The current paths therefore differ in triggers, data scope, and how they report a failed background update. Neither source trace establishes a common web/iPhone update contract.

### Proposed contract

| Change | Update the affected context | Retain or recover |
| --- | --- | --- |
| New accepted public quotes | Revalue affected holdings and watchlists from that version. Track its observation time independently from when it arrived. Refresh while visible and catch up on foreground return. | Retain the latest accepted complete snapshot on failure, show its age, and retry with bounded backoff. An older response cannot replace a newer accepted view. |
| Account mutation or account switch | After a successful mutation, reload only the signed-in account state and recalculate dependent views. Treat the signed-in account and selected instrument as part of the context key. | Cancel or discard results from an obsolete account, view or session. Preserve unsaved input during refresh. Expiry applies to the private session and should not remove public research. |
| New issuer evidence or revised research | Update the affected issuer or edition. Invalidate derived analysis when its actual inputs change, keyed by evidence and quote versions and requested context. | Display the last accepted analysis with its evidence timestamps, or an explicit unavailable state. Retry only after eligibility and freshness checks. |

The initial option is to read saved snapshots and use foreground checks rather than asking every active client to request provider acquisition. Treat scheduled acquisition health and client delivery health as separate signals. Choose intervals and backoff limits from measured quote cadence, freshness goals and resource budgets. Share the state rules across clients. Avoid persisting private browser account state as part of the public fallback.

For local verification, use a controllable clock and transport to cover missed updates while suspended, concurrent triggers, recovery after a failed read, an older response racing a newer one, and an account or ticker switch during refresh. Verify that unrelated panels and unsaved form input stay intact. The isolated replay below covers the transport and acceptance rules. UI form and panel preservation remain proposed checks.

Evidence: [browser refresh and loading](../../../../public/js/app.js), [iPhone scene lifecycle](../../../../ios/ZiidiAssist/DashboardHome.swift), [iPhone account transport](../../../../ios/ZiidiAssist/Connection.swift), and [iPhone public edition loader](../../../../ios/ZiidiAssist/CentralIntelligenceView.swift).

### Local client refresh replay

Run `node --test docs/engineering/investigations/TD-P03/experiments/client-refresh-replay.cjs`. The isolated model passed seven cases: duplicate trigger coalescing, suspension catch-up, bounded backoff and recovery while retaining accepted data, rejection of older/conflicting/malformed updates, obsolete account/ticker results, first-failure unavailable state, and returning to a previous selection while its old request is still in flight.

This model uses synthetic identities, deferred promises and fixed-clock test settings. It does not wire the controller into either client or exercise browser visibility, native lifecycle, session expiry, saved form state or production requests. Same-context overlap is prevented by coalescing. Context changes still allow two requests to overlap and discard obsolete results using selection identity rather than account/ticker strings alone.

## Dependency topology and coupling

| Boundary | Source dependencies | Runtime implications and open checks |
| --- | --- | --- |
| Browser to dashboard | The browser loads same-origin assets and calls account data and API routes. Main Worker configuration runs the Worker before its asset binding. Node can serve the same frontend with separate account files. | Static and account request handling share one Worker entry point. Runtime parity depends on dispatcher order and storage adapters even with shared handler modules. |
| iPhone to dashboard and research | The native account transport uses the main origin. The public research client separately uses the Central Intelligence origin. The position calculator also ships with the iPhone app as source evaluated locally. | The two HTTP dependencies can fail independently. A change to quote or edition shape can require native and server coordination even if the endpoints remain reachable. |
| Main Worker and Node to domain modules | The routers import ledger, research, market data, M-Pesa, Document Desk and private storage logic. Each passes runtime-specific request, identity and storage adapters. | Domain reuse reduces duplicated calculation logic. Route matching and the sequence of authorization, validation and storage calls remain runtime concerns. Research shell precedence differs in the audited paths (F-11). |
| Central Intelligence to shared modules | The research Worker imports the market adapter, issuer collector, and browser-compatible market-history code, alongside its own collection, desk, feed and answer modules. | This is source coupling. The two Workers' configured D1 databases differ, so a shared import does not imply shared state or a runtime network call. |
| Main Worker to Central Intelligence inbox | The five-minute monitor trigger invokes research alert sync. With push configured and subscriptions present, it fetches the public inbox, validates alerts, and fans out delivery rows locally using account and device relationships. | This is a runtime dependency in source, conditional on configuration and subscriptions. Inbox failure is caught at the scheduler, which continues to its delivery step. Private subscriber and device rows are selected locally and are not sent as inputs to the inbox request. Check deployed trigger outcomes before claiming delivery reliability. |

The ledger has a relatively cohesive boundary: financial replay logic is reusable behind injected I/O. Market acquisition is shared at source level, but combining acquisition, cache, storage-specific leases and archive operations in one module makes changes to freshness rules span both runtimes. The main Worker entry point combines routing, authentication, deployment bindings and schedule orchestration. Changes to path precedence or scheduler ordering can affect separate product areas. These are source conclusions; import reachability and effective deployment bindings still require a fuller inventory.

Evidence: [main Worker](../../../../worker.mjs), [Node router](../../../../server.js), [Central Intelligence Worker](../../../../central-intelligence/worker.mjs), [public inbox bridge](../../../../scripts/research-notifications.mjs), and [native research transport](../../../../ios/ZiidiAssist/CentralResearchAPI.swift).

## Security, privacy and storage boundaries

| Boundary | Source control | Residual verification |
| --- | --- | --- |
| Browser/iPhone to connected account | Worker session lookup requires an active user and a credential belonging to the same user as the session. Portfolio reads and updates use the session user. The portfolio update also checks the previous value. | Verify deployed migration state, session expiry and account switching with a dedicated test account. Audit coverage across remaining routes and adapters. |
| Public research search | The checked Worker wrapper selects `publicOnly: true` and searches without a tenant ID. The supplied Postgres and Qdrant adapters constrain public search to rows with null ownership; the vector index normalizer rejects `authority=user-upload` without a non-null owner ID. | The generic response normalizer admits null or empty ownership metadata, and the vector database treats null ownership as public. A malformed or legacy private row with missing ownership could therefore pass unless storage state and ingestion are correct. Verify production ingestion, adapter metadata preservation and fail-closed handling; no exposure is established by this source path alone. |
| Private documents | The Worker requires configured durable storage. The handler requires explicit consent on upload, uses account-scoped metadata queries and stores the supplied byte payload under account-scoped object keys. | Consent and base64 decoding do not establish that bytes were encrypted by a supported client. Verify client key lifecycle, deployed permissions, retention, and supported upload reachability before activation. |
| Private document facts | Facts contain a user identifier. Migration 0006 links facts to document ID alone, leaving owner matching outside the foreign key. | Carry F-02 forward as a latent schema integrity issue. Confirm deployed schema and writers before proposing a tenant-qualified relation. |
| Portfolio assistance | The Worker gate requires the appropriate origin and AI enablement before loading account-scoped evidence for the question. The inference call receives the question and selected evidence. | Verify actual activation, input minimization, retention, and access controls before using private evidence in external inference. A public research pilot can use public inputs exclusively. |

Private document metadata and objects use different stores. Upload writes the object before inserting metadata, and deletion removes the object before deleting its metadata. Source shows no common transaction across the object adapter and D1. A failure between steps can therefore leave an unlinked object or a metadata row without an object. Any future supported upload flow needs retry-safe reconciliation and retention checks across both stores. This is a source-derived failure path. No live storage operation was performed.

Evidence: [main Worker gates](../../../../worker.mjs), [research search boundary](../../../../scripts/research-shell.js), [vector adapter scope and validation](../../../../scripts/vector-adapter.js), [private document storage](../../../../scripts/document-storage.js), [private schema](../../../../migrations/0006_private_documents.sql), and [P02 tenancy audit](../TD-P02/DATABASE_AND_TENANT_AUDIT.md).

## API architecture and compatibility

Three contract families need distinct rules: authenticated account reads and mutations, authenticated access to public research shell data, and the separate public Central Intelligence API. Data classification and caller authentication are separate decisions. For example, main-app document search signs in the caller but uses public index scope. The native search path currently collapses error and empty result states. See the [P02 document search contract](../TD-P02/ROUTE_CONTRACT_COVERAGE.md#public-document-search-behind-account-sign-in).

Node and the Worker reuse domain handlers, with routing and authorization implemented at their outer entry points. F-11's source root cause is overlapping route ownership with different dispatcher precedence for **GET paths under `/api/v1/research/`**: the Worker checks the broad `research.handle` prefix before the shared shell, while Node checks the shell before its broad research handler. This affects the overlapping library and research-tool paths; separate edition and document-search routes are outside this overlap. Handler tests alone cannot establish parity; freeze the exact route, method, authentication result and response at each dispatcher. Other intentional or historical differences include Node login redirects for anonymous GETs and Worker JSON 401s on protected API routes. Central Intelligence separately permits public edition reads and caches successful editions by its own policy.

The first compatibility checks should freeze exact method, route selection, auth status, response shape and cache policy at the dispatcher boundary. Use signed-in and anonymous fixtures for each runtime and preserve documented differences until the supported runtime and compatibility policy are decided. Then check caller decoding and states for empty results, unavailable services, and stale evidence before considering consolidation. For public document search, report index coverage as a separate signal from a successful empty search. No live or local requests were executed in this checkpoint.

Evidence: [Worker dispatcher](../../../../worker.mjs), [Node dispatcher](../../../../server.js), and [P02 route-contract coverage](../TD-P02/ROUTE_CONTRACT_COVERAGE.md).

## Cloud infrastructure represented in the repository

| Runtime | Checked-in configuration | Source-level role | What configuration alone cannot establish |
| --- | --- | --- | --- |
| Main Cloudflare Worker | `wrangler.toml` binds `worker.mjs`, public assets, AI and a main D1 database; schedules include market, monitoring and intelligence jobs. | App-facing account API, private account storage and market/monitor paths. | Deployed binding IDs, enabled secrets, migrations, invocation history, quota use or successful provider access. |
| Central Intelligence Worker | `central-intelligence/wrangler.toml` binds a separate D1 database and AI; `CENTRAL_AI_ENABLED` is set to `0` in checked-in vars, with separate collection schedules. | Public research and derived edition service. | Deployed flag value, D1 state, job success, provider entitlements or actual inference activation. |
| Node compatibility server | `npm start` runs `server.js`; account state is stored in tenant files under its configured data directory. | Local or Node-hosted compatibility runtime for shared route/domain handlers. | Multi-process file coordination, shared state with Cloudflare, or a supported active/active deployment topology. |
| Azure and other secondary clouds | No Azure deployment manifest or Azure service call was found outside documentation; the P02 Azure plan is explicitly proposed. | Candidate workload adapters only; no secondary runtime is evidenced in this repository. | Student subscription eligibility, resources, region, deployed services, quotas, balances or operating cost. |

The repository therefore describes two separate Cloudflare Workers plus a Node compatibility runtime, not a deployed unified multi-cloud control plane. The P02 read-only Cloudflare snapshot records configuration and limited control-plane telemetry, including deployment timestamps and a zero-event observability result that does not establish request volume; actual workload usage and spend remain unknown. The Azure plan records neither subscription state nor deployment. The multi-provider plan treats Cloudflare as the canonical account boundary, but this repository does not implement a cross-provider coordinator, versioned job/result contract or cross-runtime single-writer rules. Evidence: [main Worker configuration](../../../../wrangler.toml), [Central Intelligence configuration](../../../../central-intelligence/wrangler.toml), [Node start script](../../../../package.json), [P02 resource snapshot](../TD-P02/RESOURCE_AND_COST_BASELINE.md) and [proposed Azure plan](../TD-P02/AZURE_SECONDARY_CLOUD_PLAN.md).

## AI architecture readiness at source scope

| Product surface | Checked-source architecture | Readiness limit |
| --- | --- | --- |
| Main portfolio assistance | An authenticated Worker route sends bounded private-account evidence to one fixed Workers AI model, gated by an AI binding and a D1 feature marker. | The checked route validates non-empty text, not numerical claims, cited evidence or calibration; no explicit application per-user call budget appears in the reviewed route. Runtime activation and provider retention are unknown. |
| Central Intelligence public research | A separate Worker answers from its public edition. The question path uses fixed transmission and counterpoint models, with a six-reservation-per-UTC-day counter shared by that Worker D1 database (not per user); each reservation makes one primary call and may make a second risk call when at least two citations exist. The scheduled brief has a separate once-per-day reservation for three parallel specialists and a possible synthesis call. | Checked Wrangler config sets `CENTRAL_AI_ENABLED` to `0`. Identifier/shape validation does not establish that a citation supports a claim or calculation; deployment activation and output quality are unverified. |
| iPhone portfolio insights | The app renders deterministic account insights. A `PortfolioEvidence` actor has no production caller in the reviewed tree; public research questions use the Central Intelligence API. | No active on-device model architecture for private portfolio reasoning was established. `ai-adapter.js` exposes an injected private bridge contract and returns `on-device-required` without a bridge; no Apple Foundation Models implementation or production route caller was found. |
| Model/provider selection | Source includes Groq, Together and OpenRouter adapters and several hard-coded Workers AI model IDs. | No active shared model registry, capability benchmark, automatic provider discovery, model promotion or market-outcome feedback loop is evidenced. The optional hosted adapter has no checked active caller. |


## Behavioural architecture readiness at source scope

The only user-facing rule explicitly tagged `Behaviour` compares current price and average cost with first/last distinct-price buy groups selected from the ledger. It groups buys by exact price spelling; repeated prices are aggregated, and intervening sells are not used to reconstruct lots. This is a limited ledger description; it does not establish a trading plan, infer a psychological trait or assess decision quality. Fee, drawdown, concentration and cumulative-purchase views are accounting or market measures. The checked source does not establish a behavioral event stream, plan-adherence record, emotion/self-report input, session-duration telemetry, validated behavior score or behavior-model training pipeline.

There is therefore no validated behavioral data model or behavior-specific consent and observation architecture to support psychological interpretation; this does not imply other app consent controls are absent. Any future behavior-sensitive feature would need an explicit construct, opt-in purpose and retention/deletion rules, user-visible evidence and uncertainty, coverage for missing decisions, and independent validation before making personal claims. Keep recorded transactions separate from inferred traits and never let a behavioral label trigger a portfolio mutation. This is a readiness assessment, not an endorsement of behavioral scoring. Evidence: [P02 AI and behavioural audit](../TD-P02/AI_AND_BEHAVIOURAL_AUDIT.md), [deterministic insights](../../../../public/js/insights.js) and [private account data flow](../../../../worker.mjs).

## Socio-technical readiness at repository scope

The repository documents that specified production actions require founder authorization; it also requires contributors to preserve shared work and attribute independent agent contributions and verification limits. It does not establish a staffed operations or release organization. P02's operations review found no centralized exception reporting, production dashboard, alert history, operator runbook, backup/restore exercise or live SLO evidence. Main market/alert jobs have no persisted heartbeat in the inspected handler, and the repository does not name an incident responder, data-rights owner or accountable reviewer for model promotion and production release.

These are coordination and accountability gaps, not evidence that an incident occurred. Before operating the app for external traders, assign named responsibility for incident response, data licensing/retention, user erasure, model/algorithm evaluation, deployment approval and recovery; define escalation paths and verify the runbooks with a controlled exercise. Founder authorization for specified production actions is documented; day-to-day service ownership and a recorded release-approval process are not established. Evidence: [repository collaboration and release rules](../../../../AGENTS.md), [P02 quality and operations audit](../TD-P02/QUALITY_AND_OPERATIONS_AUDIT.md), [scheduled operations audit](../TD-P02/SCHEDULED_OPERATIONS_AUDIT.md) and [supply-chain/release audit](../TD-P02/SUPPLY_CHAIN_AND_RELEASE_AUDIT.md).

## Architectural debt inventory at source scope

This is a bounded classification of evidence-backed structural debt, not a severity or likelihood ranking. Reversibility depends on deployed state and downstream consumers, which have not been established here.

| Debt item | Classification | Evidence and reversibility boundary | Safe next action |
| --- | --- | --- | --- |
| `private_document_facts.user_id` is not constrained to match the referenced document owner; no fact writer was found in the inspected handler. | Tenant/data integrity | High confidence in the checked migration; deployed schema and writers unverified. Easier to correct before a writer exists. | Confirm deployed migration and writer ownership; add an owner-matching constraint before introducing fact writes. |
| Document upload writes its object before D1 metadata; deletion removes the object before deleting metadata. | Cross-store consistency and recovery | High confidence in source ordering; interruption outcomes are possibilities, not observed incidents. Recovery may require new state after activation. | Before enabling the flow, define retry-safe compensation or reconciliation and test interruption recovery. |
| Worker and Node dispatch overlapping GET paths under `/api/v1/research/` in different orders, producing the F-11 library/tool-path mismatch. | API compatibility and dispatcher coupling | High confidence in the checked source and cited synthetic Worker request; deployed route behavior remains unknown. Code is readily changeable, but client compatibility constrains it. | Freeze method, route, authentication result and response fixtures at both dispatchers before changing route ownership. |
| Two Workers use separate configured D1 databases, so their market-cache leases do not coordinate. | Distributed coordination and redundant acquisition | High confidence in checked config/source; local replay observed one cold call with one store and two with two stores. Deployment topology and demand remain unknown. | Verify deployed bindings and refresh demand, then decide whether independent caches are intentional or need shared coordination. |

F-12 and F-19 are not listed as current source debt: their reproduced cases were corrected in the post-baseline delta, while runtime parity and quote-source selection remain open. The possible Node multi-process lost-update case is also excluded from confirmed debt because shared file access by multiple processes has not been established. Evidence: [P02 findings register](../TD-P02/TECHNICAL_FINDINGS.json), [private schema](../../../../migrations/0006_private_documents.sql), [market configurations](../../../../wrangler.toml) and [Central Intelligence configuration](../../../../central-intelligence/wrangler.toml).

## Committed repository delta since P03 admission

P03 opened from `d398b820921b0be1ac57bb616df94807b8680a03` (`fix: keep iOS account requests on the primary host`, 2026-12-05). The delta under review ends at `7b9eb94` on `codex/td-p02-lifecycle`: 96 files, 5,054 insertions and 251 deletions. This reconciliation record was published after the measured range and is not included in those counts. The counts also exclude the current unstaged worktree, which contains additional shared edits and must be reconciled separately.

| Area | Changed files | Reconciliation |
| --- | ---: | --- |
| P02 investigation records | 29 | Updated acceptance, findings, route, provider, privacy, cost, performance, native, web, and operations evidence. These records refine predecessor evidence; they do not establish deployment or release readiness. |
| P03 records and experiments | 5 | Added the acceptance review and market refresh, history-scaling, public-snapshot and client-refresh replay artifacts. Results and limits are recorded in this review. |
| P04 research records | 4 | Added competitive-research acceptance and decision-workflow research/experiment records. These do not imply P04 completion. |
| P05 records | 6 | Added blueprint, model-evaluation and pilot research records, including the release-gate evidence ledger. These are product requirements/evidence records, not authorization to skip earlier missions. |
| P06 records | 16 | Added handover and architecture-reconstruction documentation after the P05 handover. This is later-mission material and does not close P03 or P04. |
| Other engineering/product/agent documentation | 11 | Updated instructions, architecture/product records and continuity notes. |
| Implementation/configuration | 14 | Eight iOS files, three web files, the research-market module, `server.js`, and `AGENTS.md`. Changes include shared quote-change normalization, finite-number and anomaly-status handling, native privacy masking/label adjustments, document-desk fixture injection, and collective-engineering guidance. Three standalone Swift `Services` files receive syntax/message-format corrections; they are outside the app target in the reviewed source map, so these changes do not establish shipped behavior. |
| Tests | 11 | Added or extended calculation, research, document-desk, issuer, market-refresh, monitor, assistant, and UX tests. Their presence is not a current test run or release proof. |

This is a full committed-path/count reconciliation and an initial behavioral classification, not a semantic review of every documentation paragraph or every test assertion. **Criterion 2 remains partial** until every changed implementation/test path is reviewed against its relevant P03 risks and the current shared unstaged delta is separately inventoried. No current worktree changes were included in the counts above.

Separate worktree snapshot after `431c3fd` (2026-12-09): 51 tracked files were modified, with 1,161 insertions and 210 deletions, and no staged or untracked paths. The path inventory was 24 P02 records, 13 iOS files, four other documentation files, four agent-continuity files, three Central Intelligence files, two scripts, and one P05 record. These are shared/unattributed edits; this path/count snapshot is not semantic reconciliation or authorization to stage them. Recheck status before using these figures after any other agent continues work.

## Acceptance ledger

**Current ledger: 1/41 reviewed · 38 partial · 2 pending (2026-12-09).**

| # | Criterion | Status | Evidence and remaining work |
| ---: | --- | --- | --- |
| 1. | P01 and P02 evidence reviewed | Reviewed | Opening baseline reconciled; predecessor verification limits retained. |
| 2. | Repository changes reconciled | Partial | Committed delta from P03 admission to `7b9eb94` is counted and classified above; semantic review of all changed implementation/test paths and reconciliation of the current shared unstaged delta remain open. |
| 3. | Root causes established | Partial | F-05, F-11 and F-12/F-19 source paths reconciled; cross-client source-selection and remaining findings open. |
| 4. | Dependency topology reconstructed | Partial | Principal runtime and source edges mapped; inventory optional integrations and deployment bindings. |
| 5. | Coupling and cohesion evaluated | Partial | Dispatcher, domain adapters and ingestion assessed; finish module-level review. |
| 6. | Domain boundaries assessed | Partial | Connected, research and personal modes mapped; assess remaining domains. |
| 7. | Data ownership mapped | Partial | Principal authorities mapped; verify optional storage and deployed ownership. |
| 8. | Financial computation placement assessed | Partial | Dashboard and ledger traced; finish quantitative module inventory. |
| 9. | Computational complexity analysed | Partial | Position, history and ledger bounds mapped; inventory remaining hot paths. |
| 10. | Performance bottlenecks investigated | Partial | Node benchmark and client-path candidates recorded; browser, iPhone and backend measurements remain open. |
| 11. | Capacity scenarios established | Partial | Refresh and P02 user-request scenarios modeled; extend research, export and offline workloads. |
| 12. | Scalability breakpoints identified | Partial | Source caps and budget equation recorded; verify deployed budgets, query rows and freshness thresholds. |
| 13. | Concurrency risks assessed | Partial | Market lease, portfolio CAS and order guard traced; verify deployed schedules and multi-process behavior. |
| 14. | Consistency requirements established | Partial | Market, account and edition contracts mapped; check conflicting writes live or in controlled fixtures. |
| 15. | Failure propagation investigated | Partial | Collection, browser and document-store paths traced; verify recovery with fault injection. |
| 16. | Security and privacy boundaries assessed | Partial | Ownerless public-search results can pass; verify ingestion, fail-closed ownership and deployed lifecycle controls. |
| 17. | Storage architecture evaluated | Partial | D1/object ordering and tenant-scope limitations traced; validate deployed storage and recovery. |
| 18. | API architecture evaluated | Partial | Contract families, dispatcher differences and document search verified in source; runtime parity and versioning remain open. |
| 19. | Native architecture assessed | Partial | Lifecycle and refresh model recorded; verify actual integration. |
| 20. | Web architecture assessed | Partial | Refresh entry points mapped; verify actual browser behavior. |
| 21. | Cloud infrastructure evaluated | Partial | Two Cloudflare Workers and Node compatibility are mapped; Azure is plan-only, with deployment and workload evidence open. |
| 22. | AI architecture readiness assessed | Partial | Separate gated paths and missing model-evaluation loop mapped; verify activation, grounding and held-out Kenyan-market evaluation. |
| 23. | Behavioural architecture readiness assessed | Partial | One descriptive ledger rule identified; no validated event/consent model or behavior pipeline found. |
| 24. | Sustainability and costs assessed | Partial | Hypothetical costs and missing usage/emissions evidence recorded; obtain actual billing, workload and lifecycle measurements. |
| 25. | Architectural debt classified | Partial | Four source-backed debts classified without likelihood/severity claims; deployment and impact remain open. |
| 26. | Socio-technical requirements evaluated | Partial | Founder/contributor governance exists; operational ownership, incident, retention and model-release accountability remain undefined. |
| 27. | Credible alternatives compared | Partial | Market acquisition alternatives compared; extend to system boundaries. |
| 28. | Mandatory constraints established | Partial | Pilot constraints recorded; reconcile project-wide constraints. |
| 29. | Decision matrix completed | Partial | Market acquisition matrix recorded; complete wider evaluation. |
| 30. | Sensitivity analysis conducted | Partial | Acquisition overlap and quota assumptions considered; quantify with evidence. |
| 31. | Quality attribute scenarios established | Partial | [System-wide scenarios](TARGET_ARCHITECTURE.md#quality-attribute-scenarios) cover availability, consistency, privacy, interoperability, intelligence integrity and cost; numeric thresholds, owners and production SLOs remain open. |
| 32. | Fitness functions proposed | Partial | Local replay checks passed; specify operating thresholds and automated gates. |
| 33. | Target architecture documented | Partial | [Candidate target architecture](TARGET_ARCHITECTURE.md) defines candidate boundaries, ownership, async provider jobs, fitness functions, alternatives and migration evidence; no implementation, deployment validation or approval exists. |
| 34. | Evolutionary migration plan developed | Partial | Pilot sequence outlined; reconcile system migration dependencies. |
| 35. | Migration work packages established | Partial | Pilot work packages and exits recorded; expand system plan. |
| 36. | Architectural risks documented | Partial | [Initial evidence-linked risk register](ARCHITECTURAL_RISKS.md) records conditions, source evidence and candidate treatments; likelihood, impact, deployment exposure and control effectiveness are unverified. |
| 37. | Experiments and limitations documented | Partial | Market, history and client replays recorded; finish experiment inventory. |
| 38. | Independent decisions disclosed | Partial | [Decision and assumption record](DECISIONS_AND_ASSUMPTIONS.md) discloses qualitative priorities, candidate judgments, weighting limits and Codex review contributions; mission-wide tradeoffs and sensitivity assumptions still need reconciliation. |
| 39. | Permanent engineering records updated | Partial | P03 now has durable, cross-linked [target architecture](TARGET_ARCHITECTURE.md), [risk](ARCHITECTURAL_RISKS.md) and [decision](DECISIONS_AND_ASSUMPTIONS.md) records; broader reconciliation into canonical architecture/API/operations records and final accepted conclusions remains open. |
| 40. | Production and existing work preserved | Pending | Verify full mission delta and side effects at handover. |
| 41. | P04 and P05 handovers prepared | Pending | Prepare distinct handovers with unresolved evidence and dependencies. |
