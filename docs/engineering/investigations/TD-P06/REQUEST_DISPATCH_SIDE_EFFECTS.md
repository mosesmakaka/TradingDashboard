# P06 — Request Dispatch and State Side Effects

**Baseline:** committed `server.js` and `worker.mjs` at `e0d2cee973fc933027eeb465134682b20607cb6f` (unchanged in the P06 documentation commits). This is a static source trace; it does not establish deployed behavior.

## Why this slice matters

One API origin and multiple provider backends only behave as one product when request admission, state initialization, and failure semantics are predictable. The current Node and Worker dispatchers differ in when a valid session can cause account state to be initialized. A route may therefore have observable persistence effects even when it does not complete a supported operation.

## Observed request sequence

| Stage | Node `server.js` | Main Worker `worker.mjs` | Consequence |
| --- | --- | --- | --- |
| API admission | `/api/*` checks session, then `hostAllowed`, before route matching. | `/api/*` checks session before route matching. | The host/origin boundary is not implemented at the same dispatch layer. Selected write routes apply separate `trusted`/`sameOrigin` checks. |
| Early route families | Health, private documents, research shell, Document Desk, ledger, research. | Health, monitor, ledger, research, research shell, Document Desk, private documents. | Worker and Node have different route order. In particular Worker research dispatch precedes research-shell routes. |
| Account initialization | Happens inside route-specific loaders or handlers that need account files. Unknown authenticated `/api/*` falls through without calling `initializeTenantData`. | After early route families, `ensureUserData` runs before refresh, M-Pesa, insights, and the final unknown-route response. | A valid Worker session can cause default portfolio/price rows to be inserted for an otherwise unknown API request. This is a write-capable fallback path, not a pure 404. |
| Method rejection | There is no common API method gate; unrecognized method/path combinations generally reach the unknown-endpoint 404 unless a route handles them. | There is no common API method gate; after the account initialization point, unrecognized method/path combinations generally reach the unknown-endpoint 404. | Unsupported methods can take different initialization paths even when both ultimately return 404. |
| Error mapping | Errors with `status` become that status; other errors return generic 500 JSON. | Same high-level `status` mapping and generic 500 response, wrapped with Worker security headers. | Status classes are broadly similar, but headers and earlier side effects differ. |

## State effect evidence

The Worker `ensureUserData` path checks a user's `user_dashboard_data` keys. For ordinary user IDs, it inserts an empty portfolio and initial price record when either is missing. For `OWNER_ID`, it calls `ensureData`, which inserts the bundled portfolio and price assets with `INSERT OR IGNORE`. In the dispatcher, this path is called after Document Desk/private-document handling and before `/api/refresh`, the M-Pesa routes, `/api/insights`, and the unknown API fallback. Therefore an authenticated request to an unsupported `/api/...` route can perform D1 reads and insert whichever rows are missing before returning 404; the inserted portfolio content depends on which initialization branch applies.

The Node adapter initializes tenant files through route-specific data access such as `initializeTenantData` and `readTenantPortfolio`; the checked unknown-route fallback itself does not initialize an account. This conclusion concerns the route-adapter order. It does not claim that every route has identical behavior for all inputs or that a deployed database currently contains any particular rows.

## Write concurrency boundary

The Worker ledger and M-Pesa mutation paths that call `savePortfolio` perform a conditional update whose predicate includes the exact previous serialized value. If no row matches, the request returns a conflict (409) rather than silently replacing a value that changed since it was read. This is not a blanket rule for all Worker portfolio writes: initialization uses `INSERT OR IGNORE` through a separate path. The checked Node `writeTenantPortfolio` helper writes a temporary file and renames it over the portfolio file. That protects readers from a partially written JSON file, but it does not compare the file version the caller originally read with the version present at replacement time.

This is a source-level difference in the adapters' write contract. It does not establish an observed lost update in the current Node deployment: the deployment's process count, shared-file arrangement and request concurrency were not inspected. If Node is scaled to concurrent processes or shared storage, its write path needs an explicit serialization or compare-and-swap mechanism before it can claim the Worker adapter's conflict behavior. A file-backed Node instance and D1-backed Worker also remain distinct stores, so per-adapter conflict checks alone would not make cross-provider writes consistent.

## Architecture implications

1. **A 404 is not guaranteed to be side-effect free.** Clients, monitors, or future provider routers that probe route availability should not assume an unsupported authenticated path is read-only on the Worker.
2. **Failover can create asymmetric state.** Sending the same unsupported request to Node and Worker may leave Worker account rows initialized while Node does not. This makes request replay and backend switching more than a response-only decision.
3. **Initialization is a write and cost boundary.** D1 reads/inserts should occur only after a known route and supported method establish that account state is needed. This is relevant to the P02 write-budget model, but no production usage or billing was inspected here.
4. **Canonical API semantics should include side effects.** A portable contract must define admission, supported methods, state initialization, idempotency, and error mapping—not only URL, status, and JSON shape.
5. **Atomic replacement and optimistic concurrency solve different problems.** The Node rename gives atomic file visibility; the Worker conditional update detects intervening writes. A multi-instance target must define account-write ordering and conflict handling independently of the storage technology.

## Recommended fitness checks before provider failover

- For an authenticated user with no account rows, request an unknown API path and an unsupported method on each backend; assert the intended status and whether any rows/files were created.
- For each shared route family, compare state before/after equivalent valid, invalid, duplicate, and retry requests on clean isolated fixtures.
- Require route/method resolution before account bootstrap, or explicitly document initialization as part of the route contract.
- Keep backend failover disabled for account mutations until both adapters share a documented idempotency and state-ownership policy.
- Before scaling Node account writes across processes, establish single-writer ownership or add versioned compare-and-swap and conflict behavior equivalent to the chosen API contract.

These are proposed checks, not checks executed in this investigation. No API request, test, build, deployed service, or database was run or inspected for this slice.

## Evidence anchors

- [Worker API dispatch](../../../../worker.mjs#L817) · [Worker tenant initialization](../../../../worker.mjs#L215)
- [Worker portfolio compare-and-swap](../../../../worker.mjs#L258) · [Worker ledger adapter](../../../../worker.mjs#L841)
- [Node API dispatch](../../../../server.js#L926) · [Node tenant data helpers](../../../../server.js#L408)
- [Node atomic portfolio-file replacement](../../../../server.js#L413)
- [Existing route/state comparison](ROUTE_AND_STATE_OWNERSHIP.md) · [Node/Worker contract gaps](ENTRYPOINT_CONTRACT_GAPS.md)
