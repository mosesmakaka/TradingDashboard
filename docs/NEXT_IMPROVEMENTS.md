# Prioritized product backlog

## Scope

Ziidi Assist is a private personal portfolio companion for a ZiiDi Trader on the Nairobi Securities Exchange. Preserve the existing read-only product boundary, passkey protection, tenant isolation, dated quote provenance, and browser-native frontend. Do not turn the app into a brokerage or imply tick-by-tick pricing.

The roadmap is milestone-gated rather than calendar-dated. The complete implementation plan and guardrails are tracked in the TradingDashboard project in Linear. Keep this repository backlog aligned with that plan and update `DECISIONS.md` when a decision changes.

## Current baseline

At `main` commit `4039a7c954a9ef914659e149e888df7c318c1bd6` (2026-11-09), the app already has a responsive dashboard shell, portfolio and holdings views, dated performance history, allocation/concentration analysis, scenario controls, cost calculations, trade records, M-Pesa statement reconciliation, passkey-protected accounts, and a privacy-conscious PWA shell.

Later commits and `docs/PRODUCT_REDESIGN_PLAN.md` record text/table disclosures for additional charts, motion controls, a temporary privacy shield, and keyboard-navigation improvements as implemented. These items are not backlog work unless a fresh code-level review finds a regression. The earlier note that only the portfolio history chart has a table alternative is stale.

## Audit summary (verified against main source)
- Existing functionality already covers portfolio overview, holdings, performance, allocation/risk, costs, records and M-Pesa reconciliation. Keep the current API and D1 model unless the audit finds a specific gap.
- All private data and app APIs sit behind passkey sessions; D1 data is user-scoped, with tenant-isolation coverage in the existing server and Worker tests.
- Price refresh uses RapidAPI or MansaAPI, a 30-minute shared public-quote cache, and per-user dated snapshots. Keep stale, estimated and missing-price states explicit; do not imply live pricing.
- Existing CI covers calculation, market-data, reconciliation, auth/isolation, PWA and UX behavior across Node 22 and 24.
- Remaining evidence gaps: inspect authenticated screens using a safe staging account, validate the approved design with actual account data, and complete browser/accessibility checks on staging.
- No OpenAI Ads Pixel/CAPI code was found. Ads measurement is deferred until its purpose, event boundaries, consent/opt-out, and exact shared data are explicitly approved.

## Now — readiness and audit

1. **Keep design tooling optional and prepare the prototype from verified product behavior.** The user has said Figma is not required. Use the repository's existing design tokens and product redesign documentation; record any concrete access blocker only if a later design need depends on it.
   - Acceptance: a complete desktop/mobile prototype covers real-data and empty-account states, core workflows, and quote-source/freshness states. Obtain explicit user approval before implementation.
2. **Review integration permissions.** ProductOS can discover the private GitHub repository, but the available integration tools do not reveal the connector's granted scopes.
   - Acceptance: only use a reviewed, appropriately limited grant. Do not change scopes, create a ProductOS project, or import the repository without separate explicit approval.
3. **Close the source audit and review authenticated behavior on staging.** Routes, D1 data boundaries, providers, calculations, and automated coverage have been mapped from current main source. Real account screens and staging workflows remain to verify when an authorized staging account is available.
   - Acceptance: source-linked findings distinguish verified gaps from features already implemented; no API/schema migration is assumed.

## Next — design and approved implementation

4. **Complete the design prototype and user review.** Figma is optional; the repository's existing design system and verified product behavior are the source of truth. Cover desktop and mobile, real-data and empty-account states, core portfolio workflows, and data-source/quote-freshness states.
   - Acceptance: the design maps to verified API capabilities; the user explicitly approves it before redesign implementation starts.
5. **Resolve only verified product gaps after approval.** Candidate gaps from the existing audit are consistent currency/date/source formatting, navigation-label consistency, and hierarchy for real-data and empty-account states. Recheck current code and approved design prototype before opening implementation work.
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
