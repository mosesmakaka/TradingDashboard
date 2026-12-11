# Authentication and Passkey Audit — Static Source Review

**Status:** Preliminary static audit. No live account or external identity service was accessed. The Node and Cloudflare Worker implementations have separate state/persistence paths.

**Continuation update, 2026-12-11:** Paired recovery-link exchange tests reject deactivated accounts consistently and preserve the original link. Deterministic Node HTTP tests prove state rereads preserve distinct-email signups when concurrent signup requests overlap and when a delayed email invitation writes afterward. Controlled-body Node and Worker tests consume an invite before releasing a pending registration-options request and confirm both return the same invalid-invitation 403; Node rereads grant/account state after parsing. Paired setup-race tests verify matching 409 messages for an already-completed initial setup at one passkey and generic capacity rejection at two. Nine Node VM cases execute browser auth/account-management flows with mocked APIs, and account management handles non-JSON gateway responses. Both runtimes return 403 before session lookup for anonymous cross-origin credential-revocation, invitation and email-claim requests; Node HTTP and Worker request regressions cover all four routes. The full Node/Worker suite passes 281/281. This is not real-browser, authenticator, deployed-D1 or Swift runtime evidence. Node file-backed race fixes do not establish cross-process locking. See [route/client coverage](ROUTE_CONTRACT_COVERAGE.md).

## Cloudflare Worker flow

1. `/auth/login/options` accepts a same-origin POST (the outer auth dispatcher checks origin), optionally resolves a supplied email to an active user, or enables discoverable credentials. It asks `@simplewebauthn/server` for authentication options, then stores challenge ID, challenge, kind, expiry, origin, RP ID, purpose and user association in D1.
2. `/auth/login/verify` consumes the single-use challenge, checks the credential against that account or discovers active account credential, verifies WebAuthn origin/RP/challenge/user-presence and user-verification, validates the user handle for discoverable login, updates the authenticator counter conditionally, then creates a hashed session token.
3. Session lookup hashes the cookie and verifies session, credential and active user are linked by the same `user_id`; expiry deletes stale rows. Cookie is `__Host-admin_session` over HTTPS with `Path=/`, `HttpOnly`, `SameSite=Strict`, `Secure`, and 12-hour TTL.
4. Signup, email verification, invite, recovery and email-claim tokens are generated randomly, stored as hashes, bounded by expiry and subject/IP hourly email quotas. Recovery registration uses D1 batch authorization/cleanup and removes previous credentials and sessions according to the recovery path.
5. Mobile auth uses the system browser and a one-minute one-time exchange code bound to app-supplied challenge/state plus verifier. iOS stores the primary-host session token in device-only Keychain storage; the source defines a 30-day mobile session lifetime.

## Node server flow and divergence

The Node server uses the same WebAuthn library but stores credentials/users in a file under its configured data directory, sessions/challenges in process-memory maps, and email throttling in a process-memory map. It caps pending challenges at 100; its login challenge path does not use a durable shared quota. Worker sessions/challenges/quotas instead use D1. A Node process restart therefore invalidates its active sessions/challenges and resets in-memory email counters; whether that is acceptable depends on the supported deployment model. Latest project records say production private-document routes are disabled because process-local metadata is not durable.

## Runtime contract comparison

| Flow | Worker | Node | Evidence / qualification |
|---|---|---|---|
| Browser passkey signup, login, recovery, invitation and email claim | Implemented over D1 | Implemented over file-backed user state plus in-memory session/challenge/quota maps | Static route comparison and current local integration suite (267/267 passed); paired registration and email-claim tests recheck active status after deactivation. An earlier socket restriction was subsequently lifted. This is not live/deployed service validation |
| Pending challenges | D1 rows with expiry and single-use deletion; account-specific login and registration challenges are atomically capped separately at 100 unexpired rows per user; discoverable challenges have no source-level cap | Process memory; expired entries cleaned and all pending challenge types share a process-wide cap of 100 | Paired synthetic route checks show Worker admits account B after account A reaches either per-user cap, while Node's shared process cap returns 429 for B after A fills all slots. These are verified scope differences; intended cross-runtime policy remains open. Discoverable-flow and deployed edge limits remain unknown (F-06) |
| Email quotas | Durable D1 hourly subject/IP counters | Process-memory hourly subject/IP counters | Node process restart resets limits; Worker state is cross-isolate durable if its D1 binding is active |
| Native mobile PKCE handoff | `/auth/mobile/*` mounted through `scripts/mobile-auth.mjs` | No mobile-auth import or `/auth/mobile/*` route found | The native `AccountConnection` is hard-coded to the Worker hostname; this is a runtime contract difference, not evidence that local Node is intended to serve the iOS app |
| Sessions | D1 hashed token rows and credential/user status linkage | Process-memory session map | Restart behavior differs; native sessions are created only via Worker mobile handoff in checked source |

The main ceremony shape is similar: WebAuthn requires user verification, challenges retain expected origin/RP ID, and challenge consumption is single-use. Node integration regressions inject verifier results with `userVerified: false` and confirm registration is rejected with no credential persisted and sign-in is rejected without issuing a session cookie; both failed ceremonies consume their challenges. These assertions verify route handling of verifier output, not cryptographic rejection by the production library. The implementations are not interchangeable without preserving their storage, quota and mobile route differences. No race or bypass was established from this comparison.

## Positive controls observed (not a certification)

- 256-bit random tokens, SHA-256 token/session storage, challenge expiry and single consumption.
- Expected origin and RP ID are saved at challenge creation and passed to WebAuthn verification.
- Required user verification; discoverable credentials are checked against the returned user handle.
- Credential/session queries are account-scoped; account status is checked.
- Registration enforces a maximum credential count and invitation/recovery grants.
- Mutating browser routes check same-origin requests; session cookies are HTTP-only and strict same-site.
- Request bodies are bounded; email routes have subject and IP quotas.

## Risks and open questions

- **F-06:** The Worker now atomically caps account-specific login and registration options separately at 100 unexpired challenges per user using the existing user/expiry index; expiry or single-use consumption frees a slot. Migration-backed synthetic regression covers both caps, no-row rejection, login consumption, expiry, user isolation, concurrent admission and discoverable flow. Paired cross-account regressions establish that Worker admits another account at either per-user cap, whereas Node's process-wide cap rejects another account after 100 pending entries. This is an observed policy mismatch; no desired shared/global boundary has been established. Registration options are generated before the capped insert, so these controls bound persisted rows but do not rate-limit requests or expensive option generation. Discoverable challenges and repeated requests across many accounts remain unbounded in Worker application source. Confirm intended auth traffic, Cloudflare edge controls and plan quotas before closing the finding. No attack traffic or deployed abuse test was performed.
- Registration verification now rechecks that its target account is active after a synthetic status change between options and verification. Node rejects before auth-state mutation; Worker’s conditional credential insert fails inside its atomic batch and maps the inactive account to 403 after rollback. Paired invitation and recovery cases preserve credentials, sessions and grants; the recovery test covers the branch that would otherwise remove prior credentials, sessions and recovery tokens. The Worker test uses local SQLite and valid synthetic WebAuthn attestation; Node uses the injected test verifier. This does not establish cross-process Node file locking or deployed D1 behavior.
- Email-claim verification also requires the account to remain active and no longer promotes the account to active. Paired tests deactivate an account after issuing a claim and check `403` plus unchanged email/status, credentials, sessions and token; the combined inactive-plus-address-conflict case confirms both runtimes prioritize inactive status, while the existing active-account conflict case remains 409. This is local HTTP/SQLite evidence, not deployed behavior.
- Verify concurrent challenge consumption and registration grant semantics against D1 transaction behavior; verify counter semantics for authenticators that return zero or synced counters.
- Signup now returns a generic success shape for an existing non-pending email in both runtimes and sends no mail or verification token; pending-account resend remains supported. The full Node/Worker suite passes 267/267 with regressions for both Node delivery-failure interleavings, synthetic Worker lifecycle behavior, challenge-cap admission scope and inactive-account registration races. Response timing may still differ because a valid new/pending signup sends mail. Recovery-link/referrer handling, mail link host trust, proxy trust, and cleanup of expired rows still need review.
- Compare Worker/Node recovery and invite state machines line by line; existing tests are not a complete state-machine proof.
- Audit session invalidation on user disable, credential revocation and mobile sign-out across all clients.
- Verify passkey/public-key database schema evolution and authenticator compatibility from the locked library version.
- The initial suite could not load several tests because the WebAuthn dependency was absent, and a later run was initially blocked by loopback permissions. After restoring locked dependencies and enabling local loopback for tests, the current full suite passed 267/267, including Node HTTP auth and Worker lifecycle checks.

## Lifecycle transitions and recovery

| Flow | Worker state changes | Node comparison |
|---|---|---|
| Email sign-up verification | Consumes the verification token, activates the pending account and then inserts a 15-minute enrollment grant using separate D1 calls. | Applies the equivalent changes to a single file state and replaces the file. |
| New-account email invite | Verifies the invite and checks recipient availability. Creates the account, inserts an enrollment grant and then removes the original invite in separate calls. | Builds one replacement state with the account, grant and consumed invite. Worker interruption handling for this sequence remains unverified. |
| Passkey recovery | Consumes the email recovery link and separately creates a recovery enrollment grant. Successful passkey registration batches the replacement credential, removal of old credentials and sessions, cleanup of recovery grants, and creation of a new session. | Applies credential and grant changes to one file state and invalidates the recovered user’s old in-memory sessions. Existing socket-based tests assert old-session rejection after recovery. |
| Credential revocation and logout | Revocation rechecks for another passkey in the delete query and then removes associated session rows. Session lookup requires a surviving credential. Logout deletes its session and associated device registrations and queued notifications in a batch. | Last-passkey protection and targeted in-memory revocation are implemented. Node does not mount the mobile or monitor paths. |

### F-18. Interrupted email verification can consume the link before enrollment is saved

An in-process Worker request used an in-memory D1 stand-in and a synthetic verification link. The stand-in completed token consumption and account activation, then injected failure at the enrollment grant write. The first request returned 500 and the retry returned 400. The simulated account was already active and no grant was returned. The active-address response was subsequently changed to the generic signup success shape to avoid directly exposing account existence; the separate recovery flow remains a possible way forward if mail delivery and D1 are healthy. That recovery was not exercised in this check.

This is a failure recovery gap constrained to a partial write in the Worker sequence. No live account, email, or D1 service was used. The existing `node --test test/mobile-auth.test.mjs` check passed. It covers the separate one-time mobile handoff. [Findings register](TECHNICAL_FINDINGS.json)

## Native session fallback note

The iOS client retries selected authenticated reads and quote refresh against a second hard-coded host. Its saved session cookie is specifically tied to the primary hostname, and the `__Host-` cookie has no `Domain` attribute. The fallback therefore cannot reuse the primary session as written. See F-05; do not broaden cookie scope without an explicit cross-host identity design.

## Verification state

An earlier resumed Node run loaded 210 tests: 205 passed and five Node server integration cases stopped before assertions because the sandbox denied `listen(127.0.0.1)` with `EPERM`. After loopback permission was granted, earlier checkpoints passed 232/232, 244/244, 265/265 and 266/266; the current full isolated-worktree run passes 267/267. This locally verifies those checked routes, not a live passkey ceremony, physical iPhone login, email send, production D1 or deployed configuration. Historical results remain tied to their own revision.
