# Test Suite Quality and Evidence Audit

## Inventory

At the 2026-12-02 coverage-manifest snapshot, the tracked `test/` tree contained 36 paths: 30 `*.test.*` files, three JSON fixtures and three mocks. Subsequent P02 work added dispatch and domain regressions; the current tree contains 45 paths (39 test files, three JSON fixtures and three mocks). The repository has one Playwright spec in `e2e/`. The package scripts expose `npm test` (`node --test`) and `npm run test:browser`; CI runs the Node suite on Node 22 and 24 and runs browser coverage on Node 24. CI installs Chromium and WebKit for that browser job and runs `npm audit --audit-level=moderate` before build and tests.

An earlier full Node run in this investigation loaded 210 cases. With a partially installed dependency tree, 205 passed and five local-server tests stopped at `listen(127.0.0.1)` with `EPERM`. A later current-worktree run, after local loopback permission was granted, passed 231/231; that checkpoint passed 232/232. The latest isolated P02 worktree run passed 243/243, including paired ledger responses and injected persistence failures, private-document lifecycle, tenant-data response, research validation/success-response, public-search privacy/error parity, the F-15 generation-scoped M-Pesa migration/classification paths, paired ledger void/correction effects, and Worker order-reconciliation route outcomes; see the [research validation](EVIDENCE_RECONCILIATION.md#isolated-research-validation-dispatch-verification-on-2026-12-10) and [monitor route verification](EVIDENCE_RECONCILIATION.md#isolated-worker-order-reconciliation-route-verification-2026-12-10). The latest F-15/import/performance focused run passes 14/14 after generation-scoped matching and legacy migration; the latest focused Node/Worker account-lifecycle run passes 18/18 and exercises injected unverified WebAuthn registration and sign-in outcomes in Node, including challenge consumption and no sign-in cookie. The earlier failure remains useful as an environment-specific attempt, not the latest suite status. A prior baseline run loaded 192 cases because three files could not load without `@simplewebauthn/server`. Historical 210/210 success is documented elsewhere but was not reproduced against this exact checkout/runtime. No coverage percentage or branch report is configured in the inspected package scripts or CI workflow.

## What has meaningful test evidence

- Pure financial and market calculations have fixture-based examples, missing-data states, validation cases and some arithmetic assertions (`calc.test.js`, `performance-ledger.test.js`, `research.test.js`, `market-data.test.js`, `alpha-intelligence.test.js`).
- Worker routing is often tested in-process by calling `worker.fetch(Request, env)` without a listening socket. Examples include PWA access, research, central APIs, M-Pesa, tenant data, document storage and mobile auth. These tests are useful handler-level evidence, not proof of deployed bindings or Cloudflare behavior.
- Several integrations inject mock storage, vector search and AI dependencies. The fixtures and mocks intentionally exercise privacy and fail-closed contracts without network or paid services.
- The Playwright spec uses synthetic portfolio/quote fixtures and intercepts the app API routes. It checks dashboard behavior at 320, 390, 768 and 1440 pixel Chromium viewports, plus the 390 pixel case in Mobile WebKit; it checks selected responsive interactions, color contrast, a comparison flow and no page errors for that fixture scenario.
- CI’s dependency audit is a real repeatable gate in the workflow, but current audit output and a clean install result for the investigated SHA are not part of this source-only review.

## Limits and weak evidence patterns

- The Playwright flow stubs `/api/health`, tenant data, insights and refresh. It does not sign in, exercise real Node/Worker API persistence, connect to a quote provider, test offline behavior against a running deployed service, or validate the complete application workflow.
- `integration-smoke.test.js` is explicitly a synthetic contract simulation. It creates its own display object and mock pipeline; its source-string assertions establish that selected labels/guards exist in files, not that the actual iOS UI, VoiceOver, upload screen or billing configuration behaves that way. Its comments correctly state that the upload UI is not built and VoiceOver was not run.
- Some UI tests (`ux.test.js`) assert literal markup/source fragments. Such checks can detect intentional contract removal but can also pass when a control is disconnected or fail after harmless refactoring; they do not replace interaction/accessibility testing.
- Tests for Node HTTP handlers depend on loopback `listen`. An earlier environment blocked six current-worktree tests before assertions; after loopback permission was granted, the full current-worktree suite passed, including those HTTP cases. Worker Request-based route tests remain distinct from testing deployed bindings.
- Existing privacy/isolation mocks and fixture contracts do not prove a deployed R2/vector provider’s IAM policy, retention, tenant filters or encryption key lifecycle. No live service was queried.
- No checked-in iOS XCTest target or CI Xcode build/test job was identified in the reviewed project/workflow. Swift helper source checks and JavaScriptCore adapter tests cannot establish a full iOS build, lifecycle, signing, widget or accessibility result.
- No generated line/branch coverage, mutation testing, fuzzing, property-based suite, provider contract test against a controlled sandbox, or browser accessibility-tree scan is evidenced by the inspected scripts.

## Current-worktree rerun (2026-12-07)

After requesting turn-scoped local network permission for loopback HTTP integration cases, bundled Node 24 `node --test` first passed **231/231**; after adding the zero-horizon scenario regression, it passed **232/232** with zero failures, skips or cancellations. The current count is three higher than the earlier 229-test attempt. This confirms those Node server, document/M-Pesa integration assertions and scenario boundary checks in this local worktree; it does not replace clean lockfile installation, current browser/native build, device or deployed-service evidence.

The latest browser retry ran the five checked-in Playwright cases with one worker. All failed before app assertions because Chromium could not register a macOS Mach rendezvous port and Mobile WebKit aborted during startup. Four Chromium viewport passes from an earlier run remain historical evidence. This does not establish a product rendering regression.

## Assessment

Test depth is strongest for deterministic calculations, synthetic fixtures and selected in-process Worker handlers. It is mixed for Node server routes and browser interaction, and weak as evidence for production infrastructure, native runtime behavior, live data providers and full account workflows. The suite gives useful regression coverage but does not support a repository-wide completeness or production-readiness claim by itself.

This remains a bounded source and test-evidence review. P02 continuation has added targeted route-dispatch regressions; it has not added coverage instrumentation, mutation testing, fuzzing, or deployed/provider verification.
