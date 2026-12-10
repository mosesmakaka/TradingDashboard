# Database and Tenant Ownership Audit — Static Pass

## Main app identity and portfolio tables

Migration `0002_multi_user.sql` introduces `users`, adds `user_id` to credentials, sessions, challenges and invites, and moves account values to `user_dashboard_data` with primary key `(user_id, key)` and a `users(id)` foreign key. Email tokens also carry user ownership and reference `users(id)`. Main Worker portfolio access obtains the session's `userId` and includes it in reads and writes; portfolio writes use compare-and-swap against the prior JSON value. Session lookup also requires a matching active user and credential with the same `user_id`.

These are positive source controls. They do not prove that the configured D1 schema has these migrations applied or that every query in every route has been independently tested.

## Order monitor tables

Migrations `0003_order_monitor.sql` and `0005_research_alerts.sql` use user-scoped primary/unique keys for monitor rules, events, orders, revisions, and research subscriptions. `scripts/order-monitor.mjs` generally filters reads, writes, event delivery and order lookup with the authenticated `user_id`; it joins device/credential ownership before protected delivery paths. Some tables do not declare user/parent foreign keys, so ownership relies on the scoped SQL and handler checks rather than universal relational constraints. The Worker test suite includes imported-order privacy/reconciliation coverage, but P02 did not exercise a live D1 instance.

## Public research/document tables

`0004_investor_documents.sql` stores the curated public document desk without tenant ownership columns, consistent with the source's intended public/sample reference role. The fixture is synthetic and clearly status-labelled. This layer is separate from the optional private-document registry.

## Private document layer

`0006_private_documents.sql` creates `documents` with both globally unique `id` and `UNIQUE(user_id,id)`. `private_document_facts` carries `user_id`, but its foreign key references only `documents(id)`, not the `(user_id,id)` pair. The database therefore does not enforce that a private fact's `user_id` matches the owner of the referenced document. The inspected `scripts/document-storage.js` list/retrieve/remove paths constrain by both `user_id` and `document_id`; removal also deletes facts by both. No private-fact insert/write path was found in the inspected handler. This remains finding F-02: a latent schema integrity issue, not demonstrated cross-account data exposure.

`private_ingestion_runs` contains a `user_id` but no foreign key to `users`; the observed private document route remains fail-closed when persistent storage is unavailable. Deployed migration and storage state are unknown.

## Tenant test evidence

- `test/other.test.js` contains a Node test that creates two accounts and checks isolation from each other and the migrated owner; it also exercises the Node web server.
- The same file contains a Worker test that checks data routes select the tenant bound to the session.
- `test/mpesa-import.test.js` has separate Node HTTP and Worker/D1 route cases; the Worker route case passed in the P02 full-suite run, while the Node HTTP route case failed before assertions because the sandbox denied local listener creation.
- `test/vector-search.test.js` checks exact-own private isolation and public access in provider adapters. This is adapter-level test evidence, not proof of deployed vector backend policy.

No live database was queried, no migration was applied, and no cross-tenant attack was performed. Database-level tenant enforcement is partial by design and depends in several places on authenticated query predicates; that dependency deserves review in P03.

## Account-erasure implications

The schema does not provide a complete cascade path for account deletion. `user_dashboard_data`, `email_tokens`, and `monitor_research_subscriptions` declare a cascading user reference. Credentials, sessions, challenges and invites acquire `user_id` through migration but no `users` foreign key; order-monitor rules, events, orders, devices and revisions likewise have user columns without a user foreign key. `monitor_delivery` has no user column and must be removed through device-token relationships. `documents` and `private_ingestion_runs` have `user_id` but no user foreign key; `private_document_facts` cascades from `documents` but is not part of an account cascade. `email_send_limits` stores action plus a SHA-256 hash of an email or client address, depending on the action; its one-hour counter resets on later use. The current Worker source prunes up to 500 rows per five-minute scheduled run after their one-hour window expires, using index `email_send_limits_window` from migration `0007_email_send_limits_expiry.sql`; job execution, migration application and backlog recovery are unverified. The table still has no account foreign key, so individual erasure cannot target a subject hash. The 0002 migration copies legacy `dashboard_data` into `user_dashboard_data` without deleting the original rows, and no active runtime read of the original table was found. The public vector adapters expose scoped deletion operations by document/user, but no account-level coordinator was found; the optional pgvector `ingestion_runs` table itself has no `user_id`. Consequently a direct `DELETE FROM users` is not a verified or sufficient data-erasure workflow. This conclusion is static and migration-specific; actual schema, runtime retention, and optional storage activation remain unverified. See the [account lifecycle](ACCOUNT_DATA_LIFECYCLE.md#whole-account-erasure-coverage-checkpoint) and [U-13](UNRESOLVED_QUESTIONS.md).
