# UX decisions

## Product boundary

Ziidi Assist remains a portfolio tracker and decision-support tool. The current backend has no brokerage integration or order execution API, so this redesign does not add simulated order confirmation that could be mistaken for real execution. The existing sell-impact calculator remains explicitly based on a stored order-book sketch.

## Data integrity and trust

- Preserve original snapshot dates, source labels, and missing values. Use `n/a` when a stored quote is absent; do not synthesize market data or interpolate history.
- Do not clamp a quote outside its saved 52-week low/high into the chart strip. Suppress the position, label the reference as conflicting, and explain the mismatch in analyst notes.
- The display-currency selector affects converted account values, not the underlying KSh quote, cost-basis, or ledger figures. Their labels state the unit.
- The dashboard always selects the latest saved market snapshot. The 1M/3M/6M/1Y/All controls filter the chart view only; All remains the default and stored history is retained without a range cap.
- Saved watchlist membership and display preferences are browser/device-local. They are not written to shared seed/reference data or represented as account-synced settings.
- The top status says “stored snapshot,” not “live.” The full source/provider/cache details remain available in the existing provenance copy.
- Portfolio data continues to require the authenticated service; no service-worker caching of private responses is introduced.

## Interaction and accessibility

- Keep all existing analysis in the current one-page product; add a searchable keyboard section palette instead of a framework or route migration.
- Offer a compact mode and alternate status colors without changing data density defaults or removing signed gain/loss text.
- Use the approved blue Aurora accent for the logo and interactive brand surfaces; keep green/red semantic colors for positive/negative financial data.
- Allow users to filter/sort holdings and inspect the saved market-reference universe. Keep unavailable quotes visible as unavailable.
- Provide a text/table alternative for the headline history chart and keep SVG chart marks keyboard focusable.
- Use an initial skeleton during data loading and respect reduced-motion preferences.
- Offer System, Reduced, and Off motion modes plus a Calm mode; persist only these display preferences locally. Reduced motion should preserve state visibility while collapsing decorative effects.
- The temporary Hide values shield is a visual privacy aid, not encryption or access control; it must not alter stored data, exports, or calculations. Keep the dialog accessible and prevent dashboard content from appearing in print while shielded.
- Keep the keyboard palette searchable and bounded to direct section navigation and explicit focus actions; include M-Pesa import as a destination without implying a trade action.
- Keep account actions and reconciliation confirmation steps intact; do not add urgency, trade celebration, or buy/sell nudges.

## Intentionally deferred

Order placement, market streaming, news/sentiment, technical indicators, benchmark comparison, portfolio goals, notifications, and account-synced watchlists require new data/provider contracts or product decisions and are not represented with mock data. A dedicated component catalog and full visual-test infrastructure are also deferred until the shared UI surface is larger and a browser test stack is selected.
