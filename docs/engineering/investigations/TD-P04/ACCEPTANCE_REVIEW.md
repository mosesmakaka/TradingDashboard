# TD-P04 Competitive Research Acceptance

**PARTIALLY COMPLETE.** P01 is 15/15 reviewed with release verification incomplete. P02 has 44/44 overview items reviewed and 46/46 detailed outcomes recorded at bounded scopes; detailed API schemas/branches, broader Swift/browser source coverage and release evidence remain open. P03 remains 1/41 reviewed, 28 partial and 12 pending. P04 can proceed with external research while internal feasibility remains provisional. [P01 scorecard](../../../agent/TD-P01_PROGRESS.md) · [P02 feature reality matrix](../TD-P02/FEATURE_REALITY_MATRIX.md) · [P03 acceptance](../TD-P03/ACCEPTANCE_REVIEW.md)

## Opening research scope and method

Compare workflows across institutional finance, retail trading, quantitative research, behavioural analytics, AI assistance, and native product experience. Start with replay and review because both competitors already advertise mature versions of those workflows. For each dossier, distinguish a documented feature, an independently observed workflow, an inference about incentives, and an unverified claim. Record date, product surface, geography, tier and evidence limits where known. Use first-party documentation for product facts and seek independent evidence for outcomes. Missing documentation is an open question about coverage.

The four supplied diagrams are design inputs. The Intelligence Framework sets the industry comparison lenses. Review Consistency suggests dimensions to validate before assigning any score. Connected Financial Intelligence proposes links between official releases, market observations and decisions. Competitive Moat proposes layers of defensibility to test. None establishes feature completion or validated behavioural measures.

TradingDashboard has source evidence for portfolio calculations, a performance ledger, public issuer research and connected account views. The public snapshot and client refresh prototypes have local verification; they are not shipped integrations. Use the P02 feature reality matrix to distinguish those capability levels. The supplied Financial Decision Intelligence Graph score of 60/100 is a neutral starting estimate. Its gates for financial integrity, privacy, lawful data access, scientific honesty, regulatory feasibility and authorised expenditure remain unassessed.

## First competitor workflow comparison

| Competitor | Documented workflow | Implication for P04 |
| --- | --- | --- |
| TradingView | Bar Replay supports synchronized historical charts. Some adjacent surfaces retain live semantics, including alert execution and panel quotes. Historical depth depends on symbol, interval and plan. | Replay alone is established. Evaluate whether a Kenyan workflow can keep evidence, quote timestamps and the user's recorded decision aligned to the same historical cutoff. |
| TradeZella | The vendor documents planning, importing trades, and reviewing the session, with AI-assisted tagging and rule-adherence feedback. It also documents execution replay and distinguishes it from backtesting. | Journal review and AI feedback are established. Test whether contemporaneous public issuer evidence and account context improve reconstruction of why a decision was made. |

**Opportunity hypothesis.** A Kenyan investor can reconstruct a past decision faster and with fewer attribution errors when eligible issuer evidence, observed quotes, and the recorded rationale are presented together at the decision's historical cutoff. Compare this with the user's existing chart and journal workflow on the same research tasks. The hypothesis weakens if existing tools assemble equivalent evidence with similar effort, if rights or point-in-time records are inadequate, or if users cannot recover the rationale more reliably. Deeper comparative study, actual user testing and prior-art review remain open. No hands-on benchmark or competitor internal architecture assessment was performed.

A dated article or ingestion timestamp alone cannot reconstruct availability. Test late arrivals, revised filings, missing quotes and portfolio changes using source versions and explicit cutoff rules. Score evidence attribution, reconstruction accuracy and task time independently of trading returns. Kenyan coverage and an advantage over existing workflows have yet to be verified.

## Institutional and screening workflows

| Product | Documented workflow | Competitive implication and open question |
| --- | --- | --- |
| Bloomberg Terminal | Research, portfolio analytics and risk sit within the broader investment-manager workflow. BQuant Desktop adds a Bloomberg-managed research environment for custom analysis. | An integrated research-to-portfolio environment already exists at the institutional end. Compare the work needed for a Kenyan issuer review, including data entitlement and onboarding. The public pages do not establish which point-in-time sources or holdings were available to a particular subscriber. P04-S05–S06. |
| Koyfin | Saved equity screens can feed watchlists, alongside macro dashboards and portfolio analytics. Reports summarize holdings, allocation, performance and fees. | Connecting macro context and portfolios is an established product capability. Measure whether a source-linked historical decision reconstruction saves steps or improves evidence quality for the intended user. Kenyan instrument and filing coverage were not verified. P04-S07–S09. |
| Finviz | The screener combines fundamentals and technical filters; its documented Watchlist workflow connects screens, portfolios and charts. Its screener help states that historical data is available in charts, while historical screener data is unavailable on that documented surface. | Discovery-to-monitoring is established. A saved record of the evidence and criteria that justified a past screen result is a narrower comparison. The stated historical limit applies to the documented screener surface; it cannot establish a gap across other products or tools. P04-S10–S11. |

The initial comparison undercuts a broad claim that research, alerts and portfolio information are fragmented everywhere. A stronger test is whether users can reconstruct a particular NSE decision with verifiable evidence availability, original price context and their recorded rationale. Give participants an identical scenario with a revised issuer disclosure, a late arrival and an incomplete quote. Compare each workflow using only data available at the cutoff. Include a spreadsheet plus participants’ normal research sources as the low-cost baseline, provide equivalent data access for the controlled task, and record access/setup cost separately. Record completion, time, correct exclusions and evidence attribution. Where a competitor lacks equivalent access in the tested setup, report that constraint separately from workflow performance. Internal architectures, Kenyan rights, and willingness to pay remain open. No hands-on sessions or purchases were made.

## Strategy testing and simulated execution

| Product | Documented workflow | Implication for the comparison |
| --- | --- | --- |
| MetaTrader 4 | The Strategy Tester runs Expert Advisors over historical quotes, reports virtual transactions, and supports parameter optimization. | Compare the explicit test model and the visibility of assumptions. Historical optimization alone does not establish forward validity. P04-S12. |
| MetaTrader 5 | The Strategy Tester supports testing Expert Advisors across multiple instruments and offers different historical modelling modes. | Multi-instrument simulation is established. Record tick mode and synchronization assumptions when designing a cross-symbol comparison. P04-S13. |
| cTrader | The Algo workflow documents historical cBot backtesting and parameter optimization. | Compare configuration-to-result reproducibility and how reports expose assumptions. Local market data and broker coverage are separate questions. P04-S14–S15. |
| Interactive Brokers | Paper accounts support simulated trading, with published restrictions including top-of-book fills and different behavior for some orders. | Separate the simulated fill from what displayed liquidity or a broker execution can establish. P04-S16. |
| thinkorswim | Schwab describes paperMoney as practice with live-market data and thinkOnDemand as simulation using historical quotes and charts. | Keep an explicit distinction between replay time, market time and simulation state. P04-S17–S18. |

**Controlled tasks.** First, replay a dated issuer decision with the same eligible disclosures and quote inputs across workflows. Include one revised disclosure, one stale quote and an observation with no matching venue timestamp. Record whether each participant can identify the evidence actually available at the cutoff and distinguish it from later information. Second, hand users a synthetic order larger than visible liquidity and compare whether the workflow distinguishes a quote, a modelled fill and a confirmed execution. Separate research reconstruction and simulated execution in the scoring. For any event-by-event comparison, fix the time zone, price granularity, spread, fees and order assumptions; compare signals and fills before aggregate returns. If a platform cannot ingest equivalent fixtures or does not cover the same market in the tested setup, record that as a constraint and avoid comparing fill results as though inputs were identical.

These are proposed benchmark cases. No product session, broker account, execution, or Kenyan entitlement check was performed. Vendor descriptions support workflow classification, not a superiority claim about accuracy, market coverage, or trading results.

## Quantitative research and decision cutoffs

QuantConnect documents an event-driven LEAN time frontier to reduce look-ahead bias, alongside a research guide that calls out filing release delays, later revisions and survivorship. Its execution modelling exposes fills, slippage and fees as separate assumptions. QuantLib is an open-source financial modelling and risk library, a different comparison class from a backtesting platform. These are reference approaches. Neither establishes available NSE history, a production fill model for this project, or a reason to add an engine dependency before measuring the workflow. P04-S19–S22.

**Local falsification fixture.** Compare an inclusive publication-time filter with a filter that additionally needs the exact evidence version's verified availability time. A hand-specified oracle admits the original filing and one quote at the cutoff (expressed as the same instant in Nairobi time). Reject a revision with an older publication stamp but verified later availability, a row with unknown availability, and a quote that reached the system only after the cutoff. The future publication should be excluded by both methods.

Run `node docs/engineering/investigations/TD-P04/experiments/decision-cutoff.cjs`. The assertions passed. The publication-only filter admitted five of six rows, three of them incorrectly for this oracle. The availability check admitted both eligible rows and zero others. In a control with complete, consistent metadata, the filters agreed. In a control with no verified availability, the gate admitted nothing. Row order did not change eligibility, and later rows entered only when the cutoff reached their availability time. Unknown availability needs an explicit state in the product.

This is a deliberately constructed counterexample to using the publication timestamp alone. It does not estimate the error rate on real feeds or prove correctness with bad availability metadata. It tests eligibility only; selecting the applicable version among multiple eligible revisions, reconstructing historical holdings, assessing user outcomes and modelling execution remain separate work. In production, source availability and the time a user or system actually received an item can answer different questions. Establish the intended meaning and provenance before applying a cutoff.

## Decision Intelligence Graph evaluation

The supplied 60/100 is a neutral prior. The weights total 100%, and uniform 3/5 ratings produce 60/100. A revised score requires evidence per dimension. Treat the six mandatory gates as separate eligibility decisions, with unknown as a hold for real-data deployment. Synthetic evaluations can proceed within their own authorised scope.

| Option | Testable benefit | Cost and failure mode | Current disposition |
| --- | --- | --- | --- |
| Spreadsheet plus source links | Low setup and familiar manual review | Users must preserve timestamps and joins themselves; edits can obscure reconstruction | Control workflow |
| Chronological evidence timeline | Show source versions, cutoff, quote and recorded rationale in one view | Cross-issuer and cross-decision relationships may require manual tracking | First product-shaped prototype |
| Decision graph | Trace relationships across issuers, releases, portfolios, claims and decisions | Unverified links can look authoritative; richer schema and interactions cost more to maintain | Evaluate only on tasks that require relationships |

### Validation and decision rule

Use the same synthetic evidence, timestamps, labels and source links across all views. Keep portfolio data synthetic. Prepare an independently reviewed answer key before running the tasks and vary task order and interface order. Record correct evidence versions, inadmissible claims, traceable citations, time to completion, and time to update or correct records. Measure coverage separately from precision so withholding all evidence cannot pass. Record failures and task completion separately from time. No participant sample size, effect threshold or statistical significance is claimed here.

1. **Single decision.** Reconstruct a dated issuer decision with a revision released late, a stale quote and an evidence gap. Compare the timeline with the spreadsheet. If the timeline cannot improve evidence use or save meaningful time at similar accuracy, deprioritise it.
2. **Linked decisions.** Trace one disclosure affecting two issuers, a portfolio exposure and two earlier decisions. Include one plausible unsupported link and one competing interpretation. Compare the timeline and graph on this same fixture. If the graph adds no meaningful relationship-tracing gain, or increases unsupported explanations or editing cost beyond the acceptable budget, keep the timeline.
3. **Correction.** Replace an issuer statement with a later revision and confirm that the original decision view remains reproducible. Newly derived claims must show the revised evidence without rewriting the historical view.

Expose the same curated links in all arms, including the spreadsheet and timeline, to isolate presentation from evidence enrichment. Record confidence alongside correctness to detect false confidence. Set tolerable error, practical improvement and maintenance thresholds before participant testing; faster completion cannot offset more serious cutoff errors. A relational edge table can support a graph view for the prototype. Dedicated graph infrastructure needs separate evidence of scale, query or maintenance benefit. An early workflow can show the evidence, user-noted rationale and revision trail without automated scoring, predictions, or trade execution. A Kenya-specific moat remains hypothetical until source access, maintenance quality and user value are validated.

### Reusable evaluation task pack

The [participant fixture](evaluation/decision-review-fixture.json) provides eight synthetic records, four links and three tasks for the same spreadsheet, timeline and graph comparison. The [assessor protocol](evaluation/DECISION_REVIEW_PROTOCOL.md) keeps the answer key separate, records serious errors separately from completion time and sets a control against learning the same answers across views. Local checks verified the unique IDs, link endpoints and decision/review timestamp relationships. A fixture-only Copilot dry run matched the assessor key at 8/8 with zero serious false inclusions. The [scoring notes](evaluation/DECISION_REVIEW_PROTOCOL.md#scoring-dry-run) clarify unknown availability and historical revision labels. Participant testing and agreement between independent assessors remain open.

## Opening source register

All sources below are vendor documentation consulted on 2026-12-05. They establish described behavior, not independent outcome measurements or Kenyan market entitlements.

| ID | Primary source | Evidence scope |
| --- | --- | --- |
| P04-S01 | [TradingView Bar Replay help](https://www.tradingview.com/support/solutions/43000474024-how-do-i-turn-bar-replay-on/) | Chart synchronization and mixed live/replay surfaces. |
| P04-S02 | [TradingView replay data coverage](https://www.tradingview.com/support/solutions/43000692816-how-much-data-is-available-for-bar-replay/) | Plan, symbol and interval caveats for historical depth. |
| P04-S03 | [TradeZella guided trading day](https://help.tradezella.com/en/articles/16934706-getting-started-with-the-start-my-day-feature) | Planning, trading, import, review and vendor-described AI assistance. |
| P04-S04 | [TradeZella replay versus backtesting](https://help.tradezella.com/en/articles/11787298-what-is-the-trade-replay-feature-in-tradezella-and-how-does-it-compare-to-backtesting) | Vendor distinction between those workflows. |
| P04-S05 | [Bloomberg buy-side workflow](https://professional.bloomberg.com/solutions/buy-side/) | Vendor-described investment manager workflow, portfolio analytics and quantitative tools. |
| P04-S06 | [Bloomberg BQuant](https://professional.bloomberg.com/products/bloomberg-terminal/research/bquant/) | Publicly described managed compute and research environment. |
| P04-S07 | [Koyfin product features](https://www.koyfin.com/features/) | Macro, dashboards and portfolio workflow. |
| P04-S08 | [Koyfin equity screener](https://www.koyfin.com/features/stock-screener/) | Screen-to-watchlist workflow. |
| P04-S09 | [Koyfin portfolio reports](https://www.koyfin.com/features/reports/) | Report scope. |
| P04-S10 | [Finviz screener help](https://finviz.com/knowledge-base/screener/getting-started-with-screener/introduction-to-screener) | Filters, saved views and documented historical scope. |
| P04-S11 | [Finviz Watchlist](https://finviz.com/blog/the-new-finviz-watchlist-every-market-in-one-list/) | Vendor-described links between discovery and monitoring. |
| P04-S12 | [MetaTrader 4 Strategy Tester](https://www.metatrader4.com/en/automated-trading/strategy-tester) | Historical quote testing and Expert Advisor optimization. |
| P04-S13 | [MetaTrader 5 strategy testing](https://www.metatrader5.com/en/terminal/help/algotrading/testing) | Multi-instrument testing and configuration. |
| P04-S14 | [cTrader cBot backtesting](https://help.ctrader.com/ctrader-algo/backtesting-and-optimizing-cbots/) | Vendor documentation for historical cBot backtests. |
| P04-S15 | [cTrader cBot optimization](https://help.ctrader.com/ctrader-algo/documentation/cbots/optimise-a-cbot/) | Built-in parameter optimization workflow. |
| P04-S16 | [IBKR paper account limitations](https://www.interactivebrokers.com/support/faq/content/limitations-paper-trading-account-35807733) | Simulated fill and order behavior constraints. |
| P04-S17 | [Schwab thinkorswim paper trading](https://www.schwab.com/trading/thinkorswim/paper-trading) | Live-market simulation and virtual performance review. |
| P04-S18 | [Schwab thinkorswim workflow guide](https://www.schwab.com/learn/story/ways-to-get-started-with-thinkorswim) | Historical thinkOnDemand distinguished from paperMoney. |
| P04-S19 | [QuantConnect research guide](https://www.quantconnect.com/docs/v2/writing-algorithms/key-concepts/research-guide) | Look-ahead, release timing, revisions and survivorship. |
| P04-S20 | [LEAN algorithm engine](https://www.quantconnect.com/docs/v2/writing-algorithms/key-concepts/algorithm-engine) | Documented event-driven time frontier. |
| P04-S21 | [QuantConnect reality modelling](https://www.quantconnect.com/docs/v2/writing-algorithms/reality-modeling/key-concepts) | Execution model assumptions and extension points. |
| P04-S22 | [QuantLib project](https://www.quantlib.org/) | Open-source quantitative modelling and risk scope. |

## Detailed acceptance ledger

**2/49 reviewed · 25 partial · 22 pending.** This is the founder-facing checklist. Directive section 53 separately enumerates 67 formal outcomes, including machine-readable artifacts and preservation checks. Reconcile those outcomes independently before declaring closeout.

| # | Criterion | Status | Evidence or remaining work |
| ---: | --- | --- | --- |
| 1. | P01, P02 and P03 reviewed | Reviewed | Predecessor records and open verification limits reconciled. |
| 2. | Current internal capabilities established | Partial | P02 feature reality and P03 prototype scope carried forward. |
| 3. | Research scope and methodology documented | Reviewed | Opening method and six research lenses recorded. |
| 4. | Evidence and source standards applied | Partial | Opening findings sourced; broader application pending. |
| 5. | Bloomberg Terminal | Partial | Investment-manager workflow and BQuant documented; full dossier open. |
| 6. | TradingView | Partial | Replay workflow documented; full dossier open. |
| 7. | MetaTrader 4 and 5 | Partial | Separate strategy testing capability traced for each; deeper comparative review open. |
| 8. | cTrader | Partial | Historical cBot testing and optimization sourced; full dossier open. |
| 9. | Koyfin | Partial | Screens, watchlists and reports documented; full dossier open. |
| 10. | TradeZella | Partial | Plan-to-review workflow documented; full dossier open. |
| 11. | Interactive Brokers | Partial | Paper trading execution assumptions sourced; full dossier open. |
| 12. | Thinkorswim | Partial | Live-market practice and historical simulation distinguished; full dossier open. |
| 13. | Finviz | Partial | Screening and monitoring flow documented; full dossier open. |
| 14. | Quantitative platforms investigated | Partial | LEAN and QuantLib scope distinguished; wider quantitative platforms remain open. |
| 15. | AI financial applications investigated | Pending | Evidence collection and review open. |
| 16. | Native Apple experiences investigated | Pending | Evidence collection and review open. |
| 17. | Public competitor architectures assessed | Pending | Evidence collection and review open. |
| 18. | Financial methodologies compared | Partial | Point-in-time and execution assumptions traced; synthetic cutoff comparison passed. |
| 19. | Workflow and UX benchmarks conducted | Pending | Evidence collection and review open. |
| 20. | User complaints analysed | Pending | Evidence collection and review open. |
| 21. | Customer needs identified | Pending | Evidence collection and review open. |
| 22. | Behavioural economics researched | Pending | Evidence collection and review open. |
| 23. | Cognitive science and neuroscience researched | Pending | Evidence collection and review open. |
| 24. | Sociological considerations evaluated | Pending | Evidence collection and review open. |
| 25. | Macroeconomic opportunities investigated | Pending | Evidence collection and review open. |
| 26. | Current pricing researched | Pending | Evidence collection and review open. |
| 27. | Business models investigated | Pending | Evidence collection and review open. |
| 28. | Market segments assessed | Pending | Evidence collection and review open. |
| 29. | Market opportunity assumptions documented | Pending | Evidence collection and review open. |
| 30. | Data licensing assessed | Pending | Evidence collection and review open. |
| 31. | Regulatory questions identified | Pending | Evidence collection and review open. |
| 32. | Sustainability and costs assessed | Pending | Evidence collection and review open. |
| 33. | Competitive Feature Matrix completed | Pending | Evidence collection and review open. |
| 34. | Market gaps challenged | Partial | Opening hypothesis has explicit falsifiers. |
| 35. | Original innovation concepts developed | Partial | Decision reconstruction hypothesis scoped; originality unverified. |
| 36. | Technical feasibility assessed | Partial | Staged timeline and graph options scoped; implementation and data feasibility open. |
| 37. | Prior-art research performed | Pending | Evidence collection and review open. |
| 38. | Open-source opportunities assessed | Partial | LEAN and QuantLib identified as reference candidates; adoption review open. |
| 39. | Opportunity ranking completed | Partial | Neutral score reconciled and staged decision rule recorded; evidence-weighted ranking open. |
| 40. | Differentiation strategy established | Pending | Evidence collection and review open. |
| 41. | Strategic non-goals established | Partial | Initial decision-review scope and excluded capabilities documented; wider non-goals open. |
| 42. | Integrated workflows proposed | Partial | Single decision, linked decision and correction workflows proposed. |
| 43. | Product validation plan established | Partial | Task pack scored in one fixture-only dry run; participant validation and independent scorer agreement open. |
| 44. | Competitive moat hypotheses assessed | Partial | Kenya evidence-traceability moat framed as hypothesis with validation dependencies. |
| 45. | Adversarial review completed | Partial | Opening graph hypothesis challenged; broader independent review remains open. |
| 46. | Source register completed | Partial | Twenty-two first-party sources recorded. |
| 47. | Independent decisions disclosed | Pending | Evidence collection and review open. |
| 48. | Blockers disclosed | Partial | Predecessor, licensing and validation limits recorded. |
| 49. | P05 handover prepared | Pending | Evidence collection and review open. |
