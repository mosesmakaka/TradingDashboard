# Product vision

## Strategic identity

TradingDashboard is intended to grow into a Financial Intelligence Operating System (FIOS). Its guiding principle is **Understand the market. Understand your risk. Understand yourself.** It should help people investigate markets and supporting evidence, understand risk, analyze strategies and learn from recorded decisions. It must not promise profitability or certainty. This is the long-term direction, not a claim that every capability described below exists today.

## Current capability boundary

Repository records and source identify an NSE portfolio product with a SwiftUI iPhone app and WidgetKit extension, a JavaScript web application, Node and Cloudflare Worker entry points, D1 migrations, passkey account flows, on-device ledger features, market and issuer research, and automated Node and browser checks. These are repository-level observations. The live state, production configuration and user acceptance of each feature require separate verification. See `docs/IMPLEMENTATION_STATUS.md`, `docs/ARCHITECTURE.md` and `docs/agent/CURRENT_STATE.md` for evidence and limits.

The broader FIOS capabilities are proposals until they are explicitly implemented, integrated and verified. The master development programme in `docs/MASTER_ROADMAP.md` tracks that distinction by mission.

Ziidi Assist helps an NSE investor answer three questions on iPhone. What do I own? What changed since the last recorded market session? What evidence helps explain that change?

Today should surface dated valuation, observed market breadth and relevant coverage. Portfolio should explain holdings, cash, risk and historical performance. Market should connect watchlists, company research and attributed reporting. Records should preserve transactions, reconciliation and the evidence behind returns.

Document Desk should surface dated issuer documents and macro context. The native screen adds search, status/type/source filters, sorted source-labelled rows, dated fact tables, read-only CSV export, source registry access, comparison views, and Today compiled headlines. It stays read-only and does not encourage trading.

Ship an understandable local portfolio experience alongside authenticated account workflows. Preserve publisher attribution, quotation dates, account privacy and user control over widget sharing. Keep synthetic examples explicitly labeled. Prioritize an independently verified physical-device experience before public distribution. For hosted NSE data and paid infrastructure, document a verified date, source, license boundary and an approval request before claiming production use.

For client growth, let prospective investors understand the product before account setup, personalize their first useful route, and make trusted invitations and privacy-safe market sharing easy. Growth claims require cohort measurement and App Store experiments; the product must never expose private holdings to create a sharing loop.

Market research should bring official issuer disclosures and regulator research into the company workflow. Show provenance, discovery times and coverage gaps alongside observations.

Central Intelligence should make it easy to find what changed, see how much of the market is covered, and move from a source link to an evidence question.

Central Intelligence serves the iPhone from a separate public research service. Traders can look up source material, trace disclosure and deal coverage and inspect what the feed knows before using an analysis.

Company marks help traders recognize NSE counters across listing surfaces, including newly listed issuers and counters with limited trading activity. The API exposes the artwork's origin for each company.

Company events collect related reporting on earnings, deals and corporate actions so traders can trace each development from its headline to the available issuer and publisher evidence.

Company research opens from each listing and shows the same evidence available through the market-wide research screen. Traders can filter events, expand source links and search headlines or disclosures without signing in to a portfolio account.

The research desk follows developments across editions and identifies the next piece of evidence that would change the assessment. Traders can see a market pulse, scope the desk to their watchlist, check source freshness, compare archived daily editions and review the alert inbox.

Traders encounter relevant research within their normal workflow. There is no separate Central Intelligence destination. Media appears when it belongs to an attributed story or issuer.

The market assistant answers public research questions from the server and exposes original sources. Portfolio records and calculations continue to be accessed through native portfolio screens.

The app surfaces price-coverage, concentration and record summaries where users review those figures. Market research opens inside the relevant evidence card as a one-off investigation, with space for a custom public question. The answer identifies what the indexed evidence supports and what is missing.

## Visual market research lab

Traders can open public market research before connecting an account and move from a visual signal to dated evidence. Account tools stay available to connected traders.

## Mobile research delivery and layout

A trader can scan a developing story, see the next piece of evidence to look for, and open the underlying documents directly from the market overview.

## Vector search and Research Lab shell

Research Lab presents a dated, source-cited edition, featured evidence, and a two-column library including the existing Research Lab, Opportunity Radar, Constrained Screener, Drawdown & Stress, Correlation Matrix, Dividend Calendar, and Issuer Result Comparator. Search covers public documents, issuers, summaries and, when separately authorized, account-scoped encrypted uploads; results always expose snippet, source, date/period, authority, license, status, unit, currency and denominator where known. Unknowns and missing/estimated/stale/sample evidence remain visible. The shell is read-only, calm, accessible, and gives no trade advice, predictions, urgency, or celebration.

## Agent 5 (2026-11-27; additive)

Shared contracts are curated in `docs/INTERFACES.md`; Agent 5 adds no feature domain. Private document uploads, if landed, require explicit user consent, client-side encryption, account-scoped access; nothing built by Agent 5 uploads. Read-only, evidence-cited, conservative tone; no trade advice, predictions, urgency, celebration; explicit sample/missing/estimated/stale; zero billing.
