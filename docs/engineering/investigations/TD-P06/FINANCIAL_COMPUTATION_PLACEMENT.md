# P06 — Financial Computation Placement and Complexity

**Classification:** source-level method map and algorithmic complexity hypotheses at `e0d2cee973fc933027eeb465134682b20607cb6f`. No runtime profiling, independent numeric reproduction or production behavior is claimed.
**Dirty-source boundary:** Swift calculation adapters changed in the protected worktree; they are excluded from baseline claims. Main Worker and Node core calculation modules cited below were clean at P06 admission.

## Where financial computation runs

| Surface | Computation and authority visible in source | Architecture observation |
| --- | --- | --- |
| Browser dashboard | `public/js/calc.js` computes positions, cost basis, market value, realized/unrealized P&L, summary, concentration, sector exposure, day change, scenario paths, sensitivity, historical value and fee statistics. `public/js/market-history.js` builds observed NSE sessions, Radar anomalies and screen results. | Browser-visible values are calculated locally from saved inputs and supplied quotes. They are not server-certified values or trade execution. |
| Read-only Alpha/research API | `scripts/research/index.js` validates inputs, loads tenant portfolio/prices through a host adapter, reuses `calc.buildPositions`, and computes position size, reward/risk, book-fill scenario, order preview, target weights, concentration and shock scenarios. `scripts/research/market.js` computes movers, breadth, correlation, momentum, relative strength, breakouts and drawdowns. | Node and Worker share the domain implementation but provide different persistence/history loaders and request guards. Data parity is needed before output parity. |
| Portfolio AI route | Worker `portfolioEvidence()` uses shared calculations to build a bounded KES portfolio evidence object; `generateAnswer()` sends that object and the user's question to the configured model. | The model is a narrative layer over precomputed evidence in this route; it is not the authoritative calculation engine. Provider errors/feature gates are separate from math correctness. Node advertises `ai: false`, so the browser selects on-device assistance on that host. When Worker health advertises hosted AI, a later provider/request failure is shown as an error; this path does not automatically fall back to local assistance. |
| Central public-research intelligence | `central-intelligence/analysis.mjs` deterministically joins issuer documents, headlines, indexed events, sector references and market quotes into a company summary. The optional multi-agent team source is dirty at admission and Central AI is disabled in the committed config; its current behavior is not a baseline capability claim. | Public source synthesis and private portfolio calculations are separate data and trust domains. No checked route establishes that a narrative is a validated return forecast. |
| iOS application | Existing documentation and current dirty Swift/JavaScript adapter source indicate native app calculation reuse; validate the committed Swift adapter and its caller against `HEAD` before treating this as P06 baseline architecture. | The current worktree contains edits to Swift calculation adapters, so route/origin and parity statements for those edits remain worktree-only. |

## Selected method semantics from source

- `calc.buildPositions()` sorts trades by date, accumulates buys and assigns a sell's cost basis as a proportional share of the position's current aggregate cost (`costOut = p.cost * soldFraction`). This is proportional/average-cost allocation, not a FIFO-lot calculation. Financial methodology and trade-import ordering need explicit validation before the product presents it as an official tax or broker ledger basis.
- `calc.summarize()` computes market holdings value, total cost/gross, fee estimates, unrealized P&L, account value, an estimated exit fee and break-even. It uses JavaScript `Number` and returns raw numeric values; display/rounding behavior is a separate layer.
- `calc.scenarioPath()` interpolates a user-supplied shock linearly over a selected number of months and adds dated net dividend events by pay month. It is a deterministic scenario calculation, not a probability distribution or model-generated forecast.
- Research `correlation` uses paired percentage price changes for the requested interval, requires at least five valid pairs and returns explicit insufficient/constant/numeric status. It does not show causal impact or forecast utility.
- `market-history.radar()` compares the latest same-source paired-session move with up to 20 prior observed moves from a 22-session window; it uses median/MAD and a `|score| >= 3.5` unusual-move flag. That label is a descriptive anomaly, not expected return or a buy/sell signal.
- `scripts/money.js` uses `BigInt` decimal-string conversion for selected minor-unit calculations. The read-only research `order-preview` uses it for gross/fees/cash balances, while several other calculations use binary floating-point `Number` and two-decimal rounding. P06 has identified a precision/methodology boundary, not a confirmed defect; define currency precision and rounding ownership before merging account-writing paths.
- Current quote/history values carry dates/source fields, but a shared calculation function does not independently prove source licensing, point-in-time availability, corporate-action adjustment or exchange-calendar correctness.

## Complexity hypotheses

Let **T** be trade rows, **P** active positions, **S** snapshots, **K** distinct symbols and **N** requested research intervals.

| Routine | Source-inferred cost | Risk/limit visible in source |
| --- | --- | --- |
| `buildPositions(trades, quotes)` | Approximately `O(T log T + P log P)` when quotes exist for all active positions. If quote fallback invokes `lastTradePrice()` for multiple positions, the fallback filters/sorts the trade list per symbol, making the worst case approach `O(P·T log T)`. | The function copies/sorts inputs; caller limits on T/P are not part of this function's contract. This is a static worst-case reading, not measured latency. |
| `valueSeries(trades, snapshots)` | With quotes present, an upper bound is `O(S log S + S·T log T)`: snapshots are sorted, each snapshot filters trades, then `buildPositions()` sorts the retained trades. If quote fallback scans the original trade list once per active position, worst case can add `O(S·P·T log T)`. A finer bound depends on per-snapshot trade and position counts. | A candidate scalability hotspot if histories or ledgers grow; Worker history loading separately limits archived D1 rows to 90, but other callers/Node data may have different bounds. No profiling establishes user impact. |
| `dailyComparisons(trades, snapshots)` | `O(T log T + S·P)` after one trade sort when snapshots are ascending. | More incremental than recalculating all earlier trades for each point; caller order assumption is documented in source but no API contract proves every caller satisfies it. |
| Research correlation | `O(N)` in each paired series with `N` restricted to 1–89 by input validation. | Bounded by request validation, but market-data availability and paired-sample quality still affect valid output. |
| `market-history.radar()` | Builds observed sessions over all supplied snapshot/quote items, then analyzes latest 22 sessions. Per ticker median/MAD sorts at most about 20 baseline moves; final rows sort in `O(K log K)`. | Work before the 22-session slice grows with the supplied archive size. Worker market-history loader currently requests at most 90 archive rows; callers outside that path are not all covered here. |

These are source-derived complexity bounds and candidate hotspots only. Do not optimize or distribute them to Azure based on asymptotics alone. First measure representative T/P/S/K, call frequency, p95/p99 duration, memory, output equivalence and cost; then compare an incremental single-pass implementation against the current deterministic baseline with financial fixtures.

## Architectural implications for FIOS and model teams

1. Keep deterministic financial calculations as versioned domain methods with typed input/output and defined currency/date/provenance semantics. Model specialists can explain, challenge or propose alternatives, but must not silently replace calculations.
2. Any proposed new algorithm needs a named target, deterministic baseline, unit/currency/fee treatment, time-based validation, multiple-testing correction, missing-data policy and a falsification test. The P05 model-evaluation protocol supplies those gates.
3. If expensive work is moved off-device or to Azure, use immutable/versioned inputs and result provenance; compare byte-for-byte or tolerance-defined output against the local baseline. Do not route account data to a provider without the approved privacy boundary.
4. Consider an incremental fold for `valueSeries()` only after representative profiling. It would need to preserve trade ordering, same-day behavior, stale/missing quote handling, partial sales, fees and historical availability exactly.
5. Continue to present scenario, anomaly and historical-result categories separately from predictions. Model agreement or low compute latency does not increase statistical evidence.

## Evidence anchors and exclusions

- [Shared calculation module](../../../../public/js/calc.js#L55) · [historical series](../../../../public/js/calc.js#L166) · [scenario path](../../../../public/js/calc.js#L301)
- [Observed sessions and Radar](../../../../public/js/market-history.js#L88) · [research calculations](../../../../scripts/research/index.js#L48) · [market research methods](../../../../scripts/research/market.js#L1)
- [Minor-unit helper](../../../../scripts/money.js#L1) · [portfolio evidence/model route](../../../../scripts/portfolio-assistant.mjs#L6) · [bounded Worker history query](../../../../scripts/market-data.js#L385)
- **Dirty worktree only:** current iOS `Dashboard.swift`/`DashboardAdapter.js`, and Central `team.mjs`. Do not treat their changed call paths or optional team behavior as committed-baseline facts.

No numerical calculations were independently recomputed, no performance profile or benchmark ran, and no market, portfolio, AI or production data was queried.
