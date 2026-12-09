# P06 — Tenant State Boundaries

**Baseline:** committed Worker, shared modules and migrations at `e0d2cee973fc933027eeb465134682b20607cb6f`. This is a static ownership and consistency review, not a penetration test or deployed database inspection.

## State classes and owners in checked source

| State class | Source owner | Isolation/identity visible in source | Architecture consequence |
| --- | --- | --- | --- |
| Account portfolio and saved prices | Main Worker D1 `user_dashboard_data`; Node tenant files | Worker keys rows by `(user_id, key)` and uses user-scoped reads. Node resolves a tenant directory from authenticated user ID. | These are private account stores with no replication or cross-host recovery path established by source. |
| Credentials, sessions, challenges, invites | Main Worker D1; Node local adapter and process-local state | Worker query paths commonly scope by user ID, credential ID, token hash or one-time challenge ID; migration adds user ownership to legacy tables. Node state semantics differ. | Session portability and auth failover are not established. A second account host cannot be treated as a transparent replica. |
| Order-monitor rules, events, imported reports, revisions and subscriptions | Main Worker D1 | Principal route/evaluation queries use `user_id`; rules/reports/revisions include user-scoped keys. The order-revision trigger rejects older or structurally invalid updates. | Monitoring is a Worker-owned account capability. Its persistence and concurrency behavior must be included in any host move. |
| Push device and delivery queue | Main Worker D1 | Device token is the global primary key and maps to one `user_id`; delivery rows are keyed by token plus event key and obtain account ownership by joining the current device. Rebinding deletes the old token's queued deliveries before replacing ownership. | Delivery is intentionally token-oriented rather than directly user-keyed. Rebind and cleanup behavior is part of the ownership contract; schema-only audits should follow the join. |
| Private documents and encrypted objects | Main Worker private-document module, D1 metadata and configured storage adapter | Registry/fact access includes user ID; object keys include the user ID namespace. Client-held key material is not stored in the checked adapter. | D1 metadata and object bytes span separate writes and need a recovery/cleanup policy. |
| Curated issuer documents and public market records | Main Worker and Central Intelligence, in separate D1 stores | These datasets are shared research/reference state, not portfolio rows. Central and main Worker have separate data bindings in the checked configuration. | Public source records need provenance, rights, freshness and reconciliation rules; they cannot be used as evidence of account-store replication. |

These are source-visible ownership boundaries. They do not prove deployed database bindings, object-store policy, effective isolation or user experience.

## Private-document partial-write window

The checked private-document create path writes encrypted bytes to the configured storage adapter and then inserts the D1 metadata row. The delete path removes the stored object before deleting its metadata and facts. Those are two separate persistence systems with no transaction spanning both operations in this handler. If the second step fails, an upload can leave ciphertext without a registry row, or deletion can leave metadata pointing to a missing object. This is a failure mode implied by operation ordering, not an observed production incident.

Before enabling this path as a supported user feature, define idempotent operation IDs and a reconciliation strategy: for example, a durable pending/deleting state with retryable cleanup, plus an orphan scan. Do not claim atomic upload/delete semantics unless both storage writes are coordinated or compensating recovery is implemented and verified.

## Important schema nuance

`private_document_facts` stores `user_id` and its handlers filter by both `user_id` and `document_id`, while its primary key is `(document_id, metric, period_from, period_to)` and its foreign key points to the globally unique `documents.id`. In the checked schema, `documents.id` is a primary key and handlers include the authenticated owner in reads/deletes. The primary key omission is therefore not, by itself, evidence of a cross-tenant access flaw. A future schema redesign may still prefer composite ownership constraints to make the invariant explicit at the database layer.

## Design and verification implications

1. Define one canonical owner for each state class before adding provider failover. Account state, public research, push delivery and encrypted document bytes have different owners and consistency semantics.
2. Keep account identity and authorization attached to every private read/write. Globally keyed tokens or object keys must be reviewed through their ownership joins/namespaces and rebinding lifecycle.
3. Give multi-store private-document operations a recoverable state machine, idempotency key and reconciliation job before treating the endpoint as durable.
4. Verify account isolation and failure recovery with synthetic cross-user fixtures, injected failures between object and D1 operations, and replayed/reordered requests. These are proposed checks; none ran in this source review.
5. Do not infer cross-provider recovery from per-store user scoping. The checked source has no replication contract between Node files, main Worker D1, Central D1 and private object storage.

## Evidence anchors

- [Worker tenant reads and writes](../../../../worker.mjs#L215) · [Worker account-scoped CAS](../../../../worker.mjs#L258)
- [Order-monitor user-scoped queries](../../../../scripts/order-monitor.mjs#L52) · [device rebinding and import handling](../../../../scripts/order-monitor.mjs#L155)
- [Monitor ownership schema and revision trigger](../../../../migrations/0003_order_monitor.sql#L1)
- [Private-document storage and D1 operation order](../../../../scripts/document-storage.js#L190) · [owner-scoped reads and deletes](../../../../scripts/document-storage.js#L206)
- [Private-document ownership schema](../../../../migrations/0006_private_documents.sql#L8)
- [Route/state ownership overview](ROUTE_AND_STATE_OWNERSHIP.md) · [target architecture](TARGET_ARCHITECTURE_PROPOSAL.md)

Independent review: `p06_tenant_query_review` confirmed the monitor ownership/join model and identified the private-document split-write window. Agent 1 reconciled these observations against the committed source and documented the recovery implications. No tests, builds, live services or databases were exercised.
