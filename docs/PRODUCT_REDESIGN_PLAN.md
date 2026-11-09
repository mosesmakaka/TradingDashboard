# Ziidi Assist product redesign plan

## Product position

Ziidi Assist is a private, read-only NSE portfolio intelligence workspace for investors who maintain a ZiiDi Trader ledger. It should make portfolio facts easier to understand without implying that it is a broker, a live trading terminal, or a source of personalized investment advice.

The product promise:

> Understand what you own, what changed, what it costs, and where the uncertainty is.

## Design principles

1. **Trust before decoration.** Every portfolio value must retain its source, currency, and as-of context. Distinguish market snapshots, estimated values, stale prices, and missing quotes.
2. **One visual language.** Use the existing semantic design tokens and Aurora blue brand accent across the dashboard, sign-in, and account-management surfaces. Green/red remain financial meaning, never brand decoration.
3. **Progressive disclosure.** Put the portfolio headline and the few most decision-useful signals first. Keep methodology, chart data, source detail, and secondary metrics available on demand.
4. **Read-only by design.** Do not add buy/sell buttons, simulated order confirmations, urgency cues, or trading celebrations. Existing calculations and reconciliation actions remain explicit.
5. **Responsive, not merely compressed.** Desktop uses grouped section navigation; mobile prioritizes the most-used destinations and makes secondary destinations discoverable without horizontal scrolling.
6. **Accessible by default.** Keyboard operation, visible focus, text alternatives for charts, meaningful status announcements, sufficient contrast, reduced-motion support, and usable zoom are release requirements.
7. **Respect privacy.** Private portfolio data remains behind the existing authenticated service and no-store behavior. Never cache private API responses in the service worker.

## Information architecture

Use the same destination labels everywhere: Overview, Insights, Performance, Allocation, Holdings, Watchlist, Risk & scenarios, Costs, Records, and M-Pesa import. Keep account access and display preferences separate from investment analysis.

### Overview

- Primary portfolio value, share value, cash, and gain/loss against recorded cost.
- Clearly dated quote snapshot and provider/freshness status.
- One headline history chart with 1M, 3M, 6M, 1Y, and All view filters.
- A short set of high-value signals: return vs cost, concentration, price coverage, and data freshness.
- A compact holdings preview and the highest-priority evidence-backed observation.
- Secondary metrics and provenance remain expandable rather than competing with the headline.

### Insights

- Rank rule-based observations by attention/watch/information level.
- Each observation explains the evidence, calculation context, and what it does not establish.
- Avoid directive language such as "buy", "sell", or "you should".
- Clearly distinguish calculated portfolio observations from optional AI-generated explanations.

### Performance and allocation

- Use neutral, state-independent headings such as "What changed your portfolio value".
- Explain contributions from fees and individual stock price moves.
- Preserve incomplete/missing history rather than interpolating it.
- Provide text/table alternatives for every chart, not only the headline history chart.
- Label the source and date for market, FX, dividend, and reference data.

### Holdings and watchlist

- Make ticker, shares, market value, cost including fees, return, quote date, and price coverage easy to scan.
- Search, sort, and filter should remain usable on touch screens and keyboards.
- Stale or estimated prices should be visible at row level, not hidden in a global note.
- Watchlist membership remains device-local until account-scoped synchronization and conflict handling are designed.

### Risk, costs, and records

- Keep scenario assumptions editable and explain that outputs are scenarios, not forecasts.
- Explain fee assumptions and break-even calculations in plain language.
- Keep records and M-Pesa reconciliation explicit, reviewable, and reversible where the existing data model allows.
- Export only the user's authenticated data and explain the currency/unit conventions.

## Visual system

- Continue using Public Sans for interface text and Bricolage Grotesque for display headings.
- Use the existing design-token layer as the source of truth. Avoid introducing a new CSS framework or build system for visual changes.
- Apply consistent spacing, card radius, border, elevation, and control sizing through semantic tokens.
- Use blue for brand and primary actions; green/red for positive/negative values; amber for warnings and stale data.
- Prefer restrained surfaces and clear typography over decorative gradients, glass effects, or excessive motion.
- Ensure the same brand and theme behavior on overview, login, account management, and PWA shell.

## Engineering constraints

- Preserve Node.js 22+, browser-native JavaScript, Cloudflare Workers, D1, and the current passkey authentication flow.
- Preserve tenant isolation, existing owner data, migrations, session behavior, and authenticated API boundaries.
- Do not move private portfolio data into public assets, static builds, browser caches, or third-party design tools.
- Do not add a frontend framework, TypeScript toolchain, state-management package, or chart dependency without a demonstrated need.
- Do not invent market prices, financial metrics, broker capabilities, news, or instrument fundamentals.
- Keep the standalone build clearly marked as sensitive because it embeds data.

## Delivery sequence

### Phase 1 — Product clarity and visual consistency
- [x] Create the initial Ziidi Assist overview redesign concept in Figma.
- [x] Replace the misleading "Where the loss comes from" title with neutral wording.
- [ ] Align section headings, navigation labels, command dialog labels, and accessible names.
- [x] Add a live-data holdings summary for market value, recorded cost, gain/loss, and price coverage.
- [x] Improve holdings search reset, result announcements, and accessible table labeling.
- [ ] Review desktop and mobile hierarchy against real account data and empty-account states.
- [ ] Align login and account-management styling with the dashboard token system.

### Phase 2 — Data comprehension and accessibility
- [x] Add accessible text/table alternatives for allocation, performance, and monthly scenario visualizations.
- [x] Add expandable data tables for account allocation and sector exposure.
- [x] Add expandable data tables for the performance waterfall, stock gain/loss comparison, and dated contributions.
- [x] Make current-snapshot, older, estimated-from-last-trade, and undated quote states visible per holding. Conflicting quote detection remains dependent on source data that identifies conflicts.
- [ ] Unify currency, date, decimal, and source formatting across tables, charts, exports, and notes.
- [x] Add programmatic expanded-state feedback and a shared open path for the mobile More menu and Ctrl/Cmd+K command dialog.
- [ ] Validate keyboard navigation, focus return, screen-reader labels, zoom, forced-colors, and reduced-motion behavior in a real browser.

### Phase 3 — Workflow and personalization
- [ ] Improve first-run empty-account guidance without sample balances or fabricated holdings.
- [x] Add ticker and trade-type filters plus view-specific transaction counts, gross order value, and fees to the trade ledger.
- [x] Expand trade CSV exports with gross value, recorded fees, fee percentage, and total paid or received.
- [x] Improve M-Pesa reconciliation review states: show trade-only fields on demand, summarize selected mapping types, prevent incomplete or directionally inconsistent trade mappings from being submitted, and label completed outcomes clearly. Existing server-side validation and explicit consent/confirmation remain authoritative.
- [ ] Consider account-synced preferences/watchlists only after tenant-scoped APIs and conflict-safe persistence exist.
- [ ] Add verified company research only after selecting and documenting a permitted market-data provider contract.

### Phase 4 — Quality and release
- [ ] Add representative browser visual regression coverage for desktop, tablet, and phone.
- [ ] Establish Lighthouse and real-device performance baselines before setting budgets.
- [ ] Run the full Node test suite and auth/tenant-isolation regression checks.
- [ ] Verify PWA install/update/offline behavior and confirm private API responses are never cached.
- [ ] Review deployment and rollback steps before release.

## Acceptance criteria

- No portfolio calculation, ledger interpretation, market-data provenance, or authentication boundary changes as a side effect of visual work.
- All financial figures can be traced to source records, assumptions, or dated market snapshots.
- Every chart has an equivalent text/table representation.
- The product works at narrow phone widths without horizontal page overflow or loss of core actions.
- Theme, density, color-blind palette, and motion preferences remain coherent across entry points.
- No new runtime dependency is added without a documented benefit and maintenance cost.
- Automated tests pass, and browser-based visual/accessibility checks are recorded before claiming release readiness.

## Current implementation note

The Figma overview concept uses illustrative portfolio figures solely to communicate layout. It is not connected to the private account or market-data API and must never be used as a source of financial truth. The product styling foundation, live-data holdings summary, and per-holding quote provenance labels have been implemented on the feature branch. The holdings summary reads from the existing portfolio model and explicitly distinguishes estimated and older quotes. Automated tests and browser/device checks remain to be run; the broader plan is staged work, not a claim that all redesign phases are implemented.
