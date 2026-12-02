# Test Suite Quality and Evidence Audit

## Inventory

The tracked `test/` tree contains 36 paths: 30 `*.test.*` files, three JSON fixtures and three mocks. The repository has one Playwright spec in `e2e/`. The package scripts expose `npm test` (`node --test`) and `npm run test:browser`; CI runs the Node suite on Node 22 and 24 and runs browser coverage on Node 24. CI installs Chromium and WebKit for that browser job and runs `npm audit --audit-level=moderate` before build and tests.

The latest recorded full Node run in this investigation loaded 210 cases. The observed run with a partially installed dependency tree passed 205 and had five local-server tests fail at `listen(127.0.0.1)` with `EPERM`; those tests did not reach their assertions. A prior baseline run loaded 192 cases because three files could not load without `@simplewebauthn/server`. Historical 210/210 success is documented elsewhere but was not reproduced against this exact checkout/runtime. No coverage percentage or branch report is configured in the inspected package scripts or CI workflow.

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
- Tests for Node HTTP handlers depend on loopback `listen`. The current environment blocked five such tests before assertions, leaving the full Node session/account route evidence incomplete for this run. Worker Request-based route tests do not cover the Node file-backed adapter.
- Existing privacy/isolation mocks and fixture contracts do not prove a deployed R2/vector provider’s IAM policy, retention, tenant filters or encryption key lifecycle. No live service was queried.
- No checked-in iOS XCTest target or CI Xcode build/test job was identified in the reviewed project/workflow. Swift helper source checks and JavaScriptCore adapter tests cannot establish a full iOS build, lifecycle, signing, widget or accessibility result.
- No generated line/branch coverage, mutation testing, fuzzing, property-based suite, provider contract test against a controlled sandbox, or browser accessibility-tree scan is evidenced by the inspected scripts.

## Assessment

Test depth is strongest for deterministic calculations, synthetic fixtures and selected in-process Worker handlers. It is mixed for Node server routes and browser interaction, and weak as evidence for production infrastructure, native runtime behavior, live data providers and full account workflows. The suite gives useful regression coverage but does not support a repository-wide completeness or production-readiness claim by itself.

This is a source and existing-evidence review; this pass added no tests and ran no test command.
