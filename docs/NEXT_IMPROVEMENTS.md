# Prioritized product backlog

## Scope

Ziidi Assist is a private personal portfolio companion for a ZiiDi Trader on the Nairobi Securities Exchange. Preserve the existing read-only product boundary, passkey protection, tenant isolation, dated quote provenance, and browser-native frontend. Do not turn the app into a brokerage or imply tick-by-tick pricing.

The roadmap is milestone-gated rather than calendar-dated. The complete implementation plan and guardrails are tracked in the TradingDashboard project in Linear. Keep this repository backlog aligned with that plan and update `DECISIONS.md` when a decision changes.

## Current baseline

At `main` commit `4039a7c954a9ef914659e149e888df7c318c1bd6` (2026-11-09), the app already has a responsive dashboard shell, portfolio and holdings views, dated performance history, allocation/concentration analysis, scenario controls, cost calculations, trade records, M-Pesa statement reconciliation, passkey-protected accounts, and a privacy-conscious PWA shell.

Later commits and `docs/PRODUCT_REDESIGN_PLAN.md` record text/table disclosures for additional charts, motion controls, a temporary privacy shield, and keyboard-navigation improvements as implemented. These items are not backlog work unless a fresh code-level review finds a regression. The earlier note that only the portfolio history chart has a table alternative is stale.

## Now — readiness and audit

1. **Confirm design-file access.** Identify the source Figma file and check whether the authenticated Starter account can inspect it. If access remains rate-limited, wait or use a user-provided export; do not upgrade or invent a substitute.
   - Acceptance: source file and access state are recorded; the design milestone is either unblocked or clearly waiting on access.
2. **Review integration permissions.** ProductOS can discover the private GitHub repository, but the available integration tools do not reveal the connector's granted scopes.
   - Acceptance: only use a reviewed, appropriately limited grant. Do not change scopes, create a ProductOS project, or import the repository without separate explicit approval.
3. **Reconcile the audit against current source.** Verify current screens, API routes, data shapes, calculation paths, providers, auth/tenant boundaries, privacy behavior, and test coverage before proposing backend work.
   - Acceptance: source-linked findings distinguish verified gaps from features already implemented; no API/schema migration is assumed.

## Next — design and approved implementation

4. **Complete the Figma prototype and user review.** Cover desktop and mobile, real-data and empty-account states, core portfolio workflows, and data-source/quote-freshness states.
   - Acceptance: the design maps to verified API capabilities; the user explicitly approves it before redesign implementation starts.
5. **Resolve only verified product gaps after approval.** Candidate gaps from the existing audit are consistent currency/date/source formatting, navigation-label consistency, and hierarchy for real-data and empty-account states. Recheck current code and approved Figma before opening implementation work.
   - Acceptance: each change has a specific user-visible outcome and preserves calculation, provenance, privacy, and account behavior.

## Then — verification and follow-on decisions

6. **Run staging verification.** Use paper/sandbox data; check existing calculations and records workflows, stale/missing quote states, tenant isolation, responsive behavior, keyboard access, and reduced motion.
   - Acceptance: results and known gaps are recorded; no live trades or production changes.
7. **Consider deferred capabilities only after discovery and a separate scope decision.** Account-synced preferences, company research, alerts, benchmarks, win-rate/drawdown analytics, and streaming require verified data contracts, permitted sources, and product decisions. Do not mock these as working features or imply that stored quote snapshots are live.

## Delivery guardrails

- Preserve Node.js 22+, vanilla HTML/CSS/JavaScript, Cloudflare Workers/D1, and passkey authentication unless evidence supports a change.
- Use a feature branch and PR; never push directly to `main`.
- Do not introduce a runtime dependency without a documented benefit and maintenance cost.
- Preserve source dates and missing-data states; do not fabricate prices or interpolate history.
- Production, DNS, spending, and real-user messaging require separate approval.
- Close each milestone with a short outcome summary, linked artifacts/PRs, and an updated `DECISIONS.md`.
