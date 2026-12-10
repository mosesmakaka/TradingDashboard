# Native Async and Lifecycle Audit

## Account and request lifecycle

`AccountConnection` is `@MainActor` and owns the published dashboard/session state. Its request helper stamps each request with the current account generation; `reset()` invalidates the URL session, increments that generation, clears account state and stops the polling task. `reload()` assigns a separate request ID so an older concurrent reload does not overwrite a newer completed reload. Dashboard JSON decoding/calculation is moved into a detached task, then the generation is checked again before the model is published.

The quote polling helper uses a cancellable `Task.sleep`, a poll generation, and checks session/busy flags before fetching. `refreshDashboard()` also guards duplicate UI refresh calls and suppresses stale status updates after a session reset. The auth and local-ledger paths are main-actor isolated in the inspected source. These are positive source-level lifecycle controls; compilation and runtime behavior remain unverified.

## Polling reachability

The compiled `Connection.swift` defines `startQuoteMonitoring()` and `stopQuoteMonitoring()`, but repository search found no caller of `startQuoteMonitoring()` outside its own declaration. The DashboardHome scene-phase handler reloads stored account data on foreground return; it does not call `/api/refresh`. Explicit pull-to-refresh and the account-sheet quote button call `refreshDashboard()`, which does request `/api/refresh` but uses the primary-host request helper. Therefore the in-app 30-second polling loop is currently inactive, and automatic quote refresh from this app target is not established. This is recorded as F-10.

## Async UI work and remaining race risk

- Most view-owned loads use SwiftUI `.task` or `.refreshable`, allowing structured cancellation to propagate through `URLSession.data(for:)` calls.
- Some screens still wrap work in an unstructured `Task` from inside `.task` or `onChange`. Document Desk now awaits `store.load` from `.task(id: account.connected)` and consumes list facts directly instead of serial detail requests. Its separate Today card also keys its task to connection state. The store now assigns a per-load generation and publishes snapshot, notice and loading state only for the current, non-cancelled task. The guards follow both network awaits; actual overlap behavior remains source-reviewed rather than runtime-tested.
- `AccountConnection.reload()` already prevented a superseded successful request from publishing an old dashboard, but a superseded request that failed could still throw into its caller after a newer reload succeeded. The checked source now suppresses an error when a newer reload ID owns the same account generation, propagates errors from the current reload, and preserves cancellation when the account generation changes. This is a source-level mitigation; no controlled overlapping-request runtime test or device check was performed.
- Shared `IssuerIntelligence` coalesces refresh calls and only replaces an edition with an equal/newer `checkedAt`; `NewsDesk` owns its cache in an actor. The central research transport rejects redirects, limits response size, applies timeouts and uses ephemeral sessions.
- ActivityKit token observation is started from a `Task` that iterates `pushTokenUpdates`. Source review did not establish its lifetime across every account reset or activity termination path; no push-token/device flow was exercised.

## Limits

This is a targeted source pass over the compiled app's account/network lifecycle and the main asynchronous data stores, not a complete Swift concurrency proof. No strict-concurrency build, Thread Sanitizer run, simulator/device lifecycle test, offline transition, account-switch stress case, or notification-token test was performed. The disconnected service directory is excluded from compiled-app concurrency claims and is separately catalogued in `NATIVE_SOURCE_MEMBERSHIP_AND_WIRING.md`.
