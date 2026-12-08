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

Traders can open public market research before connecting an account and move from a visual signal to dated evidence. Account tools stay available to connected traders. The lab may investigate probabilistic market hypotheses, but the product presents them only as uncertain, source-linked decision support after validation; it does not promise forecasts, profitability or certainty.

## Collective and adaptive FIOS intelligence

FIOS should combine role-specialist AI analysis with deterministic financial calculations and verified public evidence. Data/provenance, Kenyan macro and market context, issuer disclosures, quantitative methods, portfolio risk and adversarial review can work concurrently where useful. A synthesis layer should show the evidence, as-of time, uncertainty, coverage gaps and meaningful disagreement. Independent agents contribute complementary reasoning; their agreement is not proof. The repository already contains an optional three-model Central Intelligence team for daily public research (transmission, counterpoint and verification) and a two-role public Q&A path, implemented in [`central-intelligence/team.mjs`](../central-intelligence/team.mjs); the checked [`CENTRAL_AI_ENABLED`](../central-intelligence/wrangler.toml) configuration is `0`, and no live model run or quality result was verified. The existing implementation fans specialists out concurrently through one Workers AI binding; it does not yet provide multi-provider routing, dynamic finance subteams or candidate-model discovery. The broader specialist council and self-improving model lifecycle below extend that limited foundation.

Build each specialist subteam around the question rather than calling every model on every request. Route by task, freshness, coverage and uncertainty; add issuer, quantitative or adversarial specialists when the evidence requires them; and return an explicit abstention when inputs or validation are insufficient. Preserve role-level evidence and disagreement so the customer can inspect how a conclusion was assembled. Measure each specialist's incremental value and cost, and remove roles that do not improve evaluated outcomes.

Treat account-specific intelligence as a separate privacy boundary. Sending account-derived context to an external model requires explicit, informed user authorization and verified provider controls for prompt/response retention, training use, access and deletion; authorization alone is not sufficient. Minimize each request to the necessary fields, keep account context out of public-research agents, and do not send it when provider terms or controls are unknown. Support revocation and honor it for future processing.

FIOS should continuously discover and evaluate stronger model and algorithm candidates, and learn from newly available market information through replayable, point-in-time research. Candidate discovery is metadata-only until source, signature/provenance, licence and security checks pass; offline evaluation is isolated from live customer outputs. Each experiment states its target, horizon, eligible universe, availability rule, baseline, scoring, frictions and minimum evidence threshold before touching holdout data, and accounts for selection bias across trials. Candidates must pass chronological out-of-sample and walk-forward comparison, independent challenge and an isolated, non-user-visible paper/shadow period. A candidate may enter a limited canary only under a preapproved release scope; automated broad promotion follows only after predeclared canary gates pass, with automatic rollback on regression. Changes to data scope, financial methodology, customer-facing claims or account-data processing require explicit review. Learning from new market information means offline replay and evaluation, not online changes to the live model. Preserve the prior version for rollback and keep failed experiments as institutional evidence. The first public research pilot uses only data sources authorized for that purpose. The broader model-discovery and promotion lifecycle is proposed; it is not present in the checked source. Existing team code remains gated by the checked configuration, and live behavior is unverified.

### The FIOS intelligence flywheel

The intended product is continuously attentive to the market, not continuously changing its own production logic. Its improvement loop has seven observable stages: (1) refresh eligible sources on their actual publication/session cadence; (2) reconcile and timestamp observations, revisions, corporate actions and source conflicts; (3) detect material changes and gaps against a versioned Kenyan-market knowledge base; (4) generate competing, testable explanations or candidate methods; (5) assign only the required data, issuer, macro, quantitative, portfolio-risk and skeptical-analysis roles concurrently; (6) synthesize a dated explanation, scenarios, uncertainty and next evidence to watch; and (7) replay resolved periods and user-authorized outcome labels to evaluate existing and candidate methods. Every stage exposes a last-success time and a degraded, stale, incomplete or unavailable state. Parallel provider/model calls are an implementation choice with bounded concurrency, freshness and rights checks—not a claim that every free endpoint may be combined or redistributed. The [provider-routing research](engineering/investigations/TD-P05/FIOS_FREE_PROVIDER_ROUTING_RESEARCH.md) records current public terms and a deny-by-default multi-provider plan; it does not verify this project's provider accounts or authorize an integration.

The user-facing value is that FIOS notices what changed, explains which evidence moved its assessment, shows the strongest alternative explanation and says what would invalidate the current view. It should answer “what changed since my last review?”, “why does it matter to this holding or market question?”, and “what should I check next?” with links to the dated source material. For example, an NSE issuer announcement may trigger issuer/disclosure extraction, corporate-action checks, an independent counter-analysis, and portfolio-impact calculation only for users who authorized account context. A CBK release may trigger macro-series comparison and affected-sector hypotheses. Missing feeds or disagreement should lower scope and confidence visibly; silence is never evidence that nothing changed.

The research loop should preserve an immutable event ledger of eligible inputs, availability times, derived features, hypotheses, assigned roles, model/algorithm versions, decision snapshots, evaluation outcomes and promotion/rollback events. This allows FIOS to learn from newly available market data by replaying the past as it was knowable at each point, discovering regime-specific failures, and comparing a growing candidate set against simple, interpretable baselines. Candidate discovery may run on a schedule or on meaningful release metadata; replay/evaluation runs on new eligible observations or a scheduled cadence. The first Kenyan research pilot should prioritize NSE session/calendar correctness, issuer and corporate-action timelines, liquidity and stale-quote detection, CBK/KNBS/Treasury context, and the rights and availability of every source. It must state which issuers, time periods and input sources it does not cover.

The [FIOS model and algorithm evaluation protocol](engineering/investigations/TD-P05/FIOS_MODEL_EVALUATION_PROTOCOL.md) defines the experiment record, point-in-time data checks, baselines, time-respecting validation, specialist-role ablation and promotion gates for this research loop. It is a proposed protocol; no candidate has passed it.

“Ahead of the curve” is a product aspiration measured as verified freshness, earlier detection of relevant evidence and useful lead time in a defined historical or prospective evaluation—not an assertion that FIOS knows the future. Autonomous operation can refresh, classify, fan out specialist work, propose hypotheses, run approved replay jobs, compare candidates, report regressions and roll back within a preapproved envelope. It cannot grant itself new data rights, expand private-data access, rewrite financial definitions, invent evidence, or represent a weak or untested signal as a reliable market edge. An output that lacks a valid point-in-time basis or fails its evidence gates must be withheld or clearly degraded, not filled in by fluent speculation.

## Mobile research delivery and layout

A trader can scan a developing story, see the next piece of evidence to look for, and open the underlying documents directly from the market overview.

## Vector search and Research Lab shell

Research Lab presents a dated, source-cited edition, featured evidence, and a two-column library including the existing Research Lab, Opportunity Radar, Constrained Screener, Drawdown & Stress, Correlation Matrix, Dividend Calendar, and Issuer Result Comparator. Search covers public documents, issuers, summaries and, when separately authorized, account-scoped encrypted uploads; results always expose snippet, source, date/period, authority, license, status, unit, currency and denominator where known. Unknowns and missing/estimated/stale/sample evidence remain visible. The shell is read-only, calm, accessible, and gives no trade advice, unsupported forecasts, urgency, or celebration. A probabilistic forecast may be considered only after the P05 model-evaluation and release gates establish evidence, calibration and uncertainty for its stated scope.

## Agent 5 (2026-11-27; additive)

Shared contracts are curated in `docs/INTERFACES.md`; Agent 5 adds no feature domain. Private document uploads, if landed, require explicit user consent, client-side encryption, account-scoped access; nothing built by Agent 5 uploads. Read-only, evidence-cited, conservative tone; no trade advice, predictions, urgency, celebration; explicit sample/missing/estimated/stale; zero billing.
