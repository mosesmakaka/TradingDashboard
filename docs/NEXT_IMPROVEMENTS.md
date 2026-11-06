# Prioritized product backlog

The current redesign delivers the loading/empty states, latest-snapshot labeling, shared semantic tokens, blue-accent branding, a grouped desktop navigation rail, a five-destination phone bar with a searchable More menu, display preferences, keyboard section palette, local watchlist, holdings filter/sort, all-history chart with optional 1M/3M/6M/1Y views, a history table alternative, and local trade export. A quote/reference mismatch is now called out rather than shown as a plausible but false range position.

1. **Accessible chart interaction:** add consistent text/table alternatives to every visualization, with keyboard, screen-reader, mobile, and reduced-motion checks. Only the portfolio-history chart currently has a complete table alternative.
2. **Consistent money and quote provenance:** unify currency/date/decimal formatting across all tables and charts; make stale quote status visible per holding and test representative locales.
3. **Account-synced preferences and watchlists:** add tenant-scoped schema/API support and conflict-safe saves before synchronizing device-local settings.
4. **Instrument research details:** introduce a verified market-data provider contract for company details, exchange calendars, and permitted news before building dedicated stock pages or screeners.
5. **Account workflow discovery:** improve order/receipt status and history using verified source records; keep it read-only unless an authorized broker execution integration is separately approved.
6. **Performance and visual QA:** add representative browser/device Lighthouse baselines and a maintained visual-regression harness before setting release budgets.
7. **Onboarding and personalization:** design empty-account setup and educational preferences after user research, without inventing account balances or risk recommendations.

No latency, Core Web Vitals, or frame-rate numbers are claimed by this repository audit or implementation.
