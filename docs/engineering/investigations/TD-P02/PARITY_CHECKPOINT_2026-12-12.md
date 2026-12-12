# TD-P02 — Authentication and Financial Boundary Checkpoint

**Date:** 2026-12-12  
**Mission status:** PARTIALLY COMPLETE  
**P03:** On hold

## Changes

- Node now matches Worker for non-mobile authentication POST admission: after allowed-host validation, unknown routes return 404 before Origin or session checks; recognized POST routes require same-origin before body parsing or session admission.
- `/auth/logout` remains a recognized endpoint, preserving the existing 401 response for a revoked session.
- The research calculation now reports `numeric_out_of_range` when a stored holding's current quote is above the supported mark-price ceiling, instead of allowing the calculation layer's prior-trade fallback to appear as a current valuation.
- Paired tests cover unknown-route requests with and without Origin, authenticated unknown routes, and a recognized cross-origin login-options request.
- The Document Desk comparison route now has paired Node/Worker coverage for a synthetic KES/USD mismatch. Both return HTTP 200 with `status: unavailable`, `currency: null`, aligned periods, no comparison rows and explicit mismatch reasons; no FX conversion is attempted.

## Verification

- Focused auth parity group: **7/7 passed**.
- Full Node/Worker test suite on this publication branch: **317/317 passed**.
- `node --check` passed for the changed JavaScript files; `git diff --check` passed.
- The focused Document Desk dispatch test passed 1/1 after adding the cross-currency route case.
- The suite used the existing SimpleWebAuthn dependency cache with `NODE_PATH` and a temporary ESM resolver. This is not a clean dependency install or CI run.
- Tests use local synthetic fixtures. No simulator, live market data, provider call, or production deployment was involved.

## Remaining scope

This closes only selected local behavior and response parity branches. Detailed API and caller coverage, provider rights, quantitative and live-data validation, native/browser runtime and accessibility, deployed behavior, and release evidence remain open. P02 therefore remains partially complete; this checkpoint does not authorize P03.

**Agent credits:** Codex (Agent 1) implemented and verified the changes. An independent Codex reviewer checked the auth policy and agreed P02 should remain on hold before P03. Agy and Copilot were unavailable due to quota limits; neither reviewed this checkpoint.
