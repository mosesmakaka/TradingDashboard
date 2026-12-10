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

Order placement, market streaming, sentiment analysis, technical indicators, benchmark comparison, portfolio goals, notifications, and account-synced watchlists require separate data/provider contracts or product decisions and are not represented with mock data. A dedicated component catalog and full visual-test infrastructure are also deferred until the shared UI surface is larger and a browser test stack is selected.


## NSE all-listings market research page (2026-11-09)

- Add a dedicated research page to the existing authenticated dashboard. The listing universe comes from the latest configured NSE provider snapshot when present; bundled reference listings are shown only as a clearly incomplete fallback. Do not claim exchange-wide coverage beyond the provider response.
- Build trend lines from dated quotes already stored in the account’s price snapshots. Show the dates and quote source, and display an insufficient-history state when fewer than two dated observations exist. Do not purchase or call a per-listing historical-data tier.
- Read Business Daily Africa’s RSS feed server-side, retain only headline, excerpt, publisher URL, and published date, and share-cache it for 15 minutes with a 24-hour stale fallback. Link readers to the original article; do not copy full articles or images.
- Research notes describe observed movement and point to source material and items to review. Do not infer sentiment, forecast returns, or issue buy/sell recommendations.
- Add the authenticated `GET /api/market/news` contract for the page. The contract returns the source URL, feed retrieval time, stale/cache status, and a bounded headline list; it exposes no portfolio data. No schema migration is needed because the existing shared `app_meta` cache is reused.
- Tools and sources used: GitHub connector for current contracts and feature-branch edits; Linear connector for issue ZII-11; Mansa Markets developer/API documentation for the existing NSE provider’s coverage and refresh constraints; Business Daily Africa RSS feed for article headlines. The Node.js CI workflow also runs for PRs targeting codex feature branches, so this stacked PR receives the existing automated suite.

This supersedes the earlier deferral of news only for source-linked Business Daily headlines and factual research notes. Sentiment analysis remains deferred.


### Per-listing research guidance follow-up (2026-11-09)

- The user asked for advice on every NSE listing using price trends and news, including Business Daily. Expand the existing “What to consider” panel into a per-listing research read that uses the selected listing's dated trend (or explicitly states when it is insufficient) and its text-matched Business Daily headlines.
- Keep the output as general, evidence-linked research prompts: check volume/liquidity, dated issuer disclosures, NSE announcements, and valuation context as applicable. Headline text matching is not proof of relevance or causation; no match is not proof of no news. Do not issue buy/sell/hold calls or personalized portfolio recommendations.
- Rationale: the page's available inputs are limited and may be stale; it does not assess valuation, financial condition, the user's goals, risk tolerance, position sizing, or costs. CMA Kenya tells investors that investment advisers should be CMA licensees ([CMA investor information](https://www.cma.or.ke/investor-information/); [licensing overview](https://www.cma.or.ke/overview-2/)). A regulated-advice product needs a separate scope and review.
- Implementation: update `public/js/market-research.js` on the feature branch with trend-aware checks and source-match caveats. No data model, provider, schema, or trading action changes.
