# Security, Privacy, Supply Chain, UX and Operations — Initial Pass

## Authentication and security

Source inspection found WebAuthn registration/authentication, bounded challenge lifetimes, account-scoped credential/session queries, token/session hashing, origin checks, HttpOnly/SameSite=Strict cookies, CSP and other response headers, bounded request bodies, and email action quotas. These are positive implementation signals, not proof of secure operation. The Node and Worker implementations differ; recovery/invitation state machines, proxy scheme detection, logout/revocation edge cases, request parsing, session expiry, audit logging, and route-by-route ownership still need review. No confirmed authentication bypass or credential exposure was established. F-29's login, recovery and signup response-body disclosures were unified across Node and Worker and are covered by local paired tests, including injected email-provider failures. Timing, automatic cleanup without user retry, deployed rate controls and disabled-account recovery support remain open; the cleanup-failure/resend path has only local synthetic coverage, and generic success responses can hide an email-provider outage.

## Privacy and data flows

- Account data includes contact/profile data, passkey public credentials, portfolio/cash/trades, price history, ledger events, watchlists/monitor state, M-Pesa reconciliation metadata, AI question/evidence and optional private-document metadata/ciphertext.
- Main app stores account data under per-user D1 rows on Worker or per-tenant local files on Node. Public quote history is cache-shared; Central Intelligence public research uses a separate worker/database configuration.
- Portfolio Q&A sends a capped question plus selected calculated holdings, account/cash values, fees, quote dates/source, history, and a bounded subset of unresolved receipt fields to Cloudflare Workers AI if the main-worker gate is enabled.
- Private document source is designed to store ciphertext plus metadata and use a client-held key reference. Current project notes state uploads remain disabled; runtime/deployment state was not checked.
- In this investigation no real user data, account credentials, or provider secrets were opened. Retention, export, account deletion, deployed logging and contractual privacy terms were not verified.

### Account erasure and retention source follow-up

The inspected authenticated route dispatchers expose logout, credential revocation, per-user invite cleanup, M-Pesa import deletion and private-document deletion/removal. A repository search across `server.js`, `worker.mjs`, `scripts/` and the iOS app found no authenticated whole-account deletion/erasure route or orchestrator that removes a user's portfolio, ledger, monitor state, credentials, sessions, invites, email tokens, private objects/vectors and related rows as one lifecycle. Logout removes the current session and associated monitor registrations/queued notifications, but is not account erasure. A P02 source update adds bounded five-minute cleanup of expired pseudonymous email/client-address quota hashes (up to 500 rows per run) and bounded expiry cleanup of monitor deliveries (up to 500 rows per `deliver()` call); schedule execution and migrations `0007`/`0009` remain unverified. The migration also retains the original `dashboard_data` legacy copy after copying to the user-scoped table. A P02 source fix now gates scheduled/direct monitor evaluation and event, delivery and rule-state writes on active account status. Migration `0008` adds a trigger that purges device-linked queued deliveries on active/non-active status transitions so old alerts cannot resume after reactivation; deployed trigger state remains unverified. Device-local ledgers, exports, backups and deployed provider/log retention sit outside server cleanup. This remains an incomplete data-erasure and retention policy; details and a proposed sequence are in the [account lifecycle review](ACCOUNT_DATA_LIFECYCLE.md#whole-account-erasure-coverage-checkpoint).

This is a static inventory, not proof about an external administrative process or current deployed database. Before launch or collection of broader customer data, define an authenticated erasure request, dependency order, object/vector cleanup, backup/log retention limits, completion record and retry behavior; then verify the operation against isolated test data. No deletion was performed during this investigation. Recorded as unresolved question U-13 pending product/legal retention decisions and implementation scope.

## AI implementation reality

- Portfolio assistant is a real source-level inference integration (`@cf/openai/gpt-oss-20b`) with evidence assembly and a prompt that requests dates/figures, missing-data caveats, scenario assumptions and non-directive language. Output is text-shape checked, but no model call or response-accuracy evaluation was performed.
- Central Intelligence has deterministic fallback brief generation plus optional multi-model review; model output is citation-validated in code, and `CENTRAL_AI_ENABLED` is set to `0` in checked config.
- `scripts/ai-adapter.js` provides provider abstractions used by `scripts/briefing-engine.js`; the [AI and behavioural audit](AI_AND_BEHAVIOURAL_AUDIT.md) traced the checked entry points and found no app or Worker caller for the briefing engine. Do not equate available adapter code with an activated provider.
- Prompt injection, hallucinated citation behavior, external data retention, model quotas, failover and AI cost remain open. No inference was invoked.

## Dependencies and CI

- `package.json` declares Node >=22, React/ReactDOM, `@simplewebauthn/server`, Playwright, esbuild, Wrangler, DM Sans assets and an override for `ws`; lockfile is tracked.
- `.github/workflows/node.js.yml` configures Node 22/24, clean npm install, moderate-level audit gate, build, Node tests, and Chromium/WebKit browser tests on Node 24. No iOS workflow was found in the initial workflow inventory.
- Latest repo history documents a successful audit/build/browser run, but P02 could not reproduce it because npm and installed dependencies were unavailable in this shell. Full test failed to load three test files/routes due to the absent WebAuthn package.
- License declared MIT; generated build records React and font licenses in `public/fonts/asset-licenses.txt`. Full transitive license inventory, notices, provenance/SBOM, advisory history and installed package tree were not inspected.

## Performance, cost and reliability

- Local synthetic calculation timings and tracked bundle sizes are recorded in the [performance baseline](PERFORMANCE_BASELINE.md). Startup, memory, battery, device latency, database growth and production availability remain unmeasured.
- Source/config describes two Workers, two D1 bindings, cron triggers, Workers AI binding, provider HTTP calls, optional KV/S3 storage, and optional vector backends. Config is not proof of deployed resources or charges.
- `scripts/market-data.js` uses a 30-minute shared cache and 10-second provider timeout; central collection uses a D1 lease to avoid concurrent collectors and preserves prior published data on collection failure according to tests/source. These are design mechanisms; live resilience not observed.
- Cost boundary: central AI config off, private uploads documented disabled, and zero-billing fixture checks exist. Main portfolio AI has its own D1 opt-in marker and is not proven disabled in deployment. No account billing review occurred.

## Product and accessibility baseline

Source contains SwiftUI tabs/workspaces, widgets, native controls, Dynamic Type in sampled views, accessibility labels/values/hints, reduce-motion checks, financial privacy masking, web landmarks, keyboard navigation, reduced-motion handling, installable PWA metadata and generic-shell offline caching. Accessibility and native-quality conclusions remain provisional until current-device VoiceOver, Dynamic Type extremes, keyboard, reduced motion, privacy shield accessibility values, and real offline flows are exercised. Historical physical-device release documentation was not replayed.

The iOS private-document encryption helper also had an unsafe pointer lifecycle (F-07): key material used Swift-allocated pointers that were passed to C `free()`, and the nonce success path did not deallocate its pointer. Since private uploads are currently documented as disabled, this was a pre-activation fix requirement rather than evidence of an active production failure.

**2026-12-09 source follow-up:** `DocumentEncryption.swift` now creates random key and nonce bytes in `Data` buffers and exposes each mutable pointer only inside `withUnsafeMutableBytes`; it checks the buffer address and `SecRandomCopyBytes` result before use. This removes the allocator mismatch and success-path nonce leak in that helper. `swiftc -typecheck` for the iOS 26 target passed. Repository search found no caller for `DocumentEncryption`, and the upload view still references different helper names; therefore this is a corrected but apparently unintegrated helper, not verification of the private upload workflow. The full Xcode build remains blocked by missing iOS Simulator runtimes during asset-catalog compilation. No Keychain/encryption runtime or physical-device test was performed.

## Operational visibility

Health/status routes and source freshness/readiness concepts exist. The central Worker has an explicit D1 collection lease, partial-data retention, catch-up logic and `/v1/status` freshness/issue reporting; the main Worker health route does not report scheduled job freshness and its configured quote/alert jobs have no visible persisted heartbeat. No centralized exception reporting, production dashboards, alert history, operator runbook, backup/restore test or live SLO evidence was established in this pass. See `SCHEDULED_OPERATIONS_AUDIT.md` for the cron map and checked-in collector test scope. Error paths must be audited for sensitive details and user-visible degraded states before concluding operational maturity.
