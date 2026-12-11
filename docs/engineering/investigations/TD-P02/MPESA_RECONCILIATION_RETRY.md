# M-Pesa Reconciliation Failure and Retry

**Date:** 2026-12-11  
**Scope:** Browser client behavior with a synthetic pending import and mocked route responses.

When `/api/mpesa/reconcile` rejects reviewed mappings, the browser now updates the live apply-button state without rebuilding the pending rows. This preserves the user's selected actions, trade fields, and consent while displaying the server error, so the user can correct or retry the same selection. A new Playwright case checks a synthetic 400 followed by a successful manual retry across a cash mapping and a fully populated stock-trade mapping; it verifies both requests carry the same reviewed decisions.

`node --check public/js/app.js`, `node --check e2e/overview.spec.cjs`, `git diff --check`, and `node --test test/ux.test.js` pass (16/16). The Playwright case has not run: this isolated checkout lacks the Playwright dependency, and prior local Chromium startup was blocked before assertions by macOS Mach rendezvous permissions. This is source and test-fixture evidence, not browser runtime acceptance. The API route's paired test covers invalid mapping rejection and no partial mutation; this UI change does not alter backend behavior.

Independent review: `/root/p02_next_gap_review` identified the mapping-loss defect and reviewed the implementation/test. Agent 1 implemented the UI fix and E2E case. No simulator, live account, or production M-Pesa statement was used. P02 remains partially complete; P03 remains on hold.
