# P06 — Authentication and Passkey Contract Gaps

**Classification:** source-level comparison of committed Node and main Worker implementations at `e0d2cee973fc933027eeb465134682b20607cb6f`. Not a security certification or live authentication test.

## Route surface

Both implementations contain email enrollment/recovery, invitations, WebAuthn registration/login, logout, credential listing/revocation and email claiming. Their code is independently implemented in `server.js` and `worker.mjs`; common path names and response shapes are not proof of behavior parity.

| Area | Node server | Main Worker | Material difference / open work |
| --- | --- | --- | --- |
| Mobile passkey routes | No `/auth/mobile/` dispatch was found in the Node auth handler. | Delegates `/auth/mobile/*` to `scripts/mobile-auth.mjs`. | Mobile endpoints are Worker-specific unless a separately reviewed Node implementation exists. The native app must not silently fail over to Node for those routes. |
| Status and credential methods | `/auth/status` accepts GET/HEAD; `/auth/credentials` accepts GET/HEAD. | These handlers accept GET only. | HEAD behavior is not contract-aligned. Confirm whether any client/proxy relies on it before claiming parity. |
| Session state | `auth.json` stores account/auth records; `sessions` and WebAuthn `challenges` are process-local Maps. | Session and challenge records are written/read through D1. | Node restarts or multiple Node processes do not share session/challenge Maps. Worker D1 has a different lifetime and scale-out model. Account-state migration does not itself migrate active sessions safely. |
| Credential/account state | Reads and writes JSON auth state under Node's `dataDir`. | Reads and writes D1 tables for users, credentials, email tokens, invites, challenges and sessions. | Different transaction, locking, backup, consistency and concurrent-update behavior. Do not treat the hosts as active-active identity replicas. |
| Email rate limits | In-memory process state keyed by action/subject/IP. | D1-backed quota accounting, using the platform client-IP header. | Process-local Node limits can diverge across processes/restarts; Worker has persistent shared accounting within its D1 boundary. Proxy/IP normalization is not proven equivalent. |
| Origin/host validation | `trusted(req)` checks configured host allowlist and compares parsed Origin to `originFor(req)`; auth requests also check host before route handling. | `sameOrigin(request)` compares Origin to request URL origin; POST requests are checked centrally in `routeAuth`. | These checks are structurally different and have different host/proxy inputs. A common reverse-proxy/header contract and negative cases are needed before backend substitution. |
| Unauthenticated access | GET/HEAD paths requiring a session redirect to `/login`; non-GET paths return JSON 401. | `/auth/credentials` unauthenticated returns JSON 401; protected POST routes are handled within the Worker auth router. | Browser navigation and API clients may observe different status/redirect paths. Document route-by-route response behavior rather than one blanket auth contract. |

## Source anchors

- [Node auth handler and state file](../../../../server.js#L117) · [Node auth state read/write](../../../../server.js#L143) · [Node in-memory session/challenge declarations](../../../../server.js#L120) · [Node session gate](../../../../server.js#L279) · [Node auth routes](../../../../server.js#L448)
- [Worker auth dispatch and shared origin check](../../../../worker.mjs#L148) · [Worker session lookup](../../../../worker.mjs#L267) · [Worker auth routes](../../../../worker.mjs#L357) · [Worker credential routes](../../../../worker.mjs#L682) · [mobile auth module](../../../../scripts/mobile-auth.mjs)
- [D1 multi-user schema](../../../../migrations/0002_multi_user.sql#L1) · [initial session/challenge schema](../../../../migrations/0001_initial.sql#L1)

## Architecture implications

1. **One app needs an explicit identity authority per deployment.** Switching account API hosts changes the session store and may change which auth routes exist; health checks do not establish session portability.
2. **Do not copy session secrets as a generic failover measure.** A failover design must specify identity source, credential custody, revocation, session invalidation, passkey recovery, cookie scope, token expiry and user-visible reauthentication.
3. **Storage migrations need transactional semantics.** Node JSON file rewrites and D1 operations have different concurrency and atomicity. A migration or dual-write design needs conflict detection, idempotency, backup/restore and a cutover boundary.
4. **Shared schemas and route conformance should precede backend selection.** Establish exact request/response fields, status branches, cookie attributes, origin/proxy assumptions, rate limits, credential limits and error privacy for each endpoint.
5. **Current source does not establish deployed settings.** No active host, reverse proxy, session cookie, external email delivery, rate-limit volume, credential behavior or recovery workflow was exercised during this review.

No credentials, account records, passkeys, live endpoints, email providers, tests, builds or deployments were used. This is a source comparison only.
