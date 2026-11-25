# Project Alpha

## Audit and reference workflows

The app is a SwiftUI client with an embedded JavaScript adapter. Cloudflare Workers and the Node server share research and ledger calculations. D1 migrations establish tenant state, authentication and order monitoring. The current journal supports opening statements, checkpoints, splits, income, charges and classified cash receipts. It replays saved executions and validates endpoints. No verified point-in-time fundamentals store, adjusted historical universe, licensed continuous depth, or structured Kenyan fixed-income or fund feed is connected. The staged service files need source and integration review before they count as capabilities.

TradingView and Finviz expose explicit screen filters and units. Koyfin separates the eligible universe from the chosen criteria. IBKR separates delayed and licensed data from user preferences. Apply those ideas through visible typed filters and a coverage denominator. [TradingView](https://www.tradingview.com/support/solutions/43000718885-tradingview-screeners-walkthrough/) · [Finviz](https://finviz.com/help/screener.ashx) · [Koyfin](https://www.koyfin.com/help/my-screens/) · [IBKR](https://www.interactivebrokers.com/en/trading/globalanalyst.php)

Seeking Alpha’s source documentation illustrates why factor grades need point-in-time, licensed fundamentals. Sharesight separates income, cash flows and FX effects. TradeZella differentiates actual trade review from counterfactual backtesting. These boundaries inform the prerequisites below. [Seeking Alpha](https://help.seekingalpha.com/basic/where-do-you-source-your-market-data-from) · [Sharesight](https://www.sharesight.com/blog/how-sharesight-calculates-your-investment-performance/) · [TradeZella](https://help.tradezella.com/en/articles/11787298-what-is-the-trade-replay-feature-in-tradezella-and-how-does-it-compare-to-backtesting)

Hisa documents brokerage as a separate regulated service. Dyer & Blair’s materials show the local CDS account context. CBK describes DhowCSD for Treasury securities. Alpha uses the concepts of instrument identity and source separation and leaves execution outside the research workflow. [Hisa](https://hisa.freshdesk.com/support/solutions/articles/60001644131-is-hisa-regulated-by-capital-markets-of-authority-cma-) · [Dyer & Blair](https://www.dyerandblair.com/CDS1.pdf) · [CBK](https://www.centralbank.go.ke/wp-content/uploads/2025/12/DhowCSD-Frequently-Asked-Questions.pdf)

## Dependency-ordered backlog

| Stage | Capability | Implemented evidence and dependency |
| --- | --- | --- |
| Foundation | 11 True Profit Engine | Partial. Existing Modified Dietz and reconciled replay, deterministic decimal position and trade rounding added. Next validate attribution with broker statements, normalize execution fees and make corrections auditable across providers. |
| Foundation | 12 Corporate Action Intelligence | Partial. Existing manual atomic split event and validation. Needs dated issuer evidence, adjustment conventions, idempotent ingestion and support for additional event types. |
| Foundation | 13 Dividend and Cash Flow Intelligence | Partial. Recorded receipt classification, net income and labeled projections exist. Need confirmed corporate events and reconciliation across entitlement dates and balances. |
| Foundation | 14 Smart Portfolio Import | Partial. Existing CSV and reconciled receipts. Needs broker-specific statement mappings, reviewable PDF extraction and identity/total checks. |
| Foundation | 15 Diaspora Investment Mode | Partial. Dated currency reference/display exists. Historical FX, multi-currency cash and cross-border costs remain prerequisites. |
| Discovery | 1 Opportunity Radar | Implemented for saved quotes. Native Market entry plus shared Worker/Node calculation. Continuous scanning needs licensed reliable feeds and operational verification. |
| Discovery | 2 Natural Language Stock Screener | Implemented for constrained English, visible typed rules and saved NSE quote fields. Unsupported input receives guidance. Fundamentals and broader linguistic interpretation remain open. |
| Discovery | 20 Kenyan Capital Markets Super Terminal | Partial NSE equities and dated FX. Requires independently licensed or official Treasury, money-market, REIT and macro adapters with verified instrument identifiers. |
| Research | 3 Company DNA | Blocked on point-in-time fundamentals, sector cohorts and coverage thresholds. Company profile already available. |
| Research | 4 Financial Statement X-Ray | Blocked on dated statement facts with issuer evidence, fiscal periods and restatement handling. |
| Evaluate | 5 Valuation Studio | Pending after verified financials and explicit valuation assumptions. |
| Evaluate | 8 Hidden Risk Detector | Partial via existing matched-return correlation and concentration. Needs adjusted series, sensitivity and reliable factor proxies. |
| Evaluate | 9 Liquidity and Execution Intelligence | Partial via dated order-book fill model. Needs usable volume and licensed depth history. |
| Evaluate | 10 Pre-Trade Decision Cockpit | Partial. Existing research tools open with the company symbol prefilled. Fee/cash preview now rounds in decimal minor units. Needs a combined order-free workflow, tick rules, gap risk and full fee schedules. |
| Simulate | 6 Portfolio Digital Twin | Partial. Existing isolated previews and stress calculations. Needs a versioned scenario book isolated from live holdings. |
| Simulate | 7 Economic Crisis Simulator | Partial. Existing account/ticker price shocks. Needs multi-factor and sector scenarios with clearly bounded spillover assumptions. |
| Simulate | 16 Strategy Laboratory | Blocked on a historical universe and reliable adjustment series before measuring results without look-ahead or survivorship bias. |
| Simulate | 17 Paper Trading and Market Replay | Partial saved-price replay. Needs an isolated cash/inventory ledger and defensible fill sequencing. Historical book coverage is externally restricted. |
| Learn | 18 Behavioural Trading Coach | Pending structured notes and enough decision/trade pairs to report evidence without speculative diagnosis. |
| Manage | 19 Investment Thesis Engine | Pending durable thesis, falsifiers, source timestamps and event mapping. Depends on verified company facts and corporate events. |

The first Alpha route is Market → Opportunity Radar → company profile → Research and model. It reuses the current company news, Intelligence Lens and authenticated research forms. Source coverage is visible on Radar and present in the research catalog. No schema migration or provider credentials are introduced.
