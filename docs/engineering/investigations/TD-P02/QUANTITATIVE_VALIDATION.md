# Quantitative Methodology Audit — Initial Pass

## Audited calculations

| Tool | Source method | Data sufficiency and bias controls | P02 assessment |
|---|---|---|---|
| Breadth / movers | Simple percentage change between the latest two observed sessions, paired by symbol | Includes only symbols present in both sessions; output carries paired/observed counts and prior date | Descriptive snapshot statistic. No breadth universe or exchange-calendar completeness check was established in this path. |
| Momentum | Cumulative simple price return from the first to last of `periods + 1` observed sessions | Periods limited to integer 1–89; missing quote returns explicit `missing_quotes`; insufficient session count returns `insufficient_history` | Price-only return, not dividend/split adjusted. It uses observed sessions, not calendar days or a named benchmark. |
| Drawdown | Maximum peak-to-later-trough decline over the selected observed-price window | Uses only available ordered window values; gaps return explicit `missing_quotes`; dates of peak/trough are reported | Price-only maximum drawdown; corporate-action adjustment and total-return semantics are not present in this calculation. |
| Breakout | Compares latest price with max/min of prior observations in the requested window | Current/latest observation is excluded from the prior high/low range | This avoids using the current point to set its own threshold. No volume/liquidity confirmation is included. |
| Relative strength | Difference, in percentage points, between symbol and benchmark cumulative simple price returns over the same window | Requires complete symbol and benchmark quotes for the window | A fixed-window relative return, not a standardized factor model or risk-adjusted measure. |
| Correlation | Pearson correlation of simple interval returns using only complete paired intervals | Requires at least five complete paired returns; reports actual pair count and handles constant series | Five pairs is a minimal computational floor, not evidence of statistical stability. No p-value, confidence interval, or outlier treatment is provided. |
| Issuer radar anomaly | Robust standardized latest move against same-source historical moves; median/MAD; requires at least ten baseline moves; cutoff `|score| >= 3.5` | Latest and immediately prior sessions are excluded from baseline; symbol must be paired and source-consistent; even medians use an overflow-safe midpoint | Directional anomaly flag, not forecast. If MAD is zero or history is short, score is null rather than forcing an anomaly. Full universe completeness/freshness depends on collected source data. |
| CBK indicators | Strict table/label/unit parsing, official dated observations, bounded response size and timeout; retains prior observations on source failure | Rejects future/invalid dates and malformed numeric values; tries a second official page before declaring unavailable | Source-status handling is explicit. No statistical forecasting is performed in this module. |

## Numerical range and serialization check

Static inspection found that the shared session builder accepts any finite positive quote and the research calculations divided one accepted price by another without checking the derived result. A synthetic momentum case from `1e-308` to `1e308` produced an infinite percentage in JavaScript; JSON serialized it as `null` while the result retained `status: "ok"`. The same percentage helper fed movers and relative-strength, correlation's covariance squares could overflow even when each interval return remained finite, and Opportunity Radar's even-length median added two large finite returns before dividing. No provider request was made.

`scripts/research/market.js` now returns `numeric_out_of_range` for market calculations whose percentage or intermediate result cannot be represented, reports `partial_numeric_coverage` plus `invalidMoves` for breadth/movers when some paired changes are unrepresentable, and normalizes returns before Pearson covariance so finite large values do not overflow squared deviations. `public/js/market-history.js` uses an overflow-safe midpoint for an even-sample median and exposes `anomalyStatus` when a Radar score is unavailable, including `numeric_out_of_range` when the standardized score overflows. The iPhone Research Lab now maps the per-row state to explanatory text. These changes preserve simple returns and MAD methodology and apply no arbitrary quote-price cap. `test/research.test.js` and `test/alpha-intelligence.test.js` cover range failures, positive/negative/constant correlation, large finite Radar baselines, overflowed anomaly scores, insufficient history, missing provenance, and a zero-MAD baseline; the latest focused alpha/research suites pass 26/26, and the four-suite combined set passes 35/35. This is a numerical-boundary regression check; it does not validate provider plausibility, every instrument limit, signal value, or NSE data completeness.

## Hand-check of existing research fixture

`test/research.test.js` supplies prices `[10, 12, 9, 10, 11, 13]` over six observed dates for `AAA`, with `BBB` exactly twice each price. Independently:

- Cumulative price return is `(13 / 10 - 1) × 100 = 30%`.
- The maximum peak-to-trough drop is `(12 - 9) / 12 × 100 = 25%`.
- The latest value 13 is above the prior-window high 12, so the breakout result is `above`.
- Both symbols have identical interval returns, so Pearson correlation is 1, with five paired intervals.
- The latest two sessions both advanced, so the paired breadth fixture has two advances.

These are narrow arithmetic checks of a synthetic fixture and align with the existing assertions. They do not validate methodology against real exchange sessions or independently establish signal usefulness.

## Independent hand reconciliation of the composite ledger fixture

The opening statement is KES 100 cash plus 10 shares at KES 10, for KES 200 equity. A midpoint deposit of KES 100 and dividend of KES 5, less KES 1 in tax and KES 1 in fees, leave KES 203 cash. The closing-day 2-for-1 split creates 20 shares. The sale of two shares adds KES 11 in proceeds, and a KES 20 withdrawal leaves KES 194 cash and 18 shares. At KES 6 per share, closing equity is KES 302.

Net external flow is KES 80, so gain is KES 22. In this ten-day window the midpoint deposit has a weight of one half and the final withdrawal has zero weight. Weighted capital is KES 250, giving a Modified Dietz return of 8.8%.

A direct local call to the production calculation module matched these hand values. In a one-variable negative control, lowering the closing checkpoint cash by one minor unit returned `statement_mismatch` and suppressed numeric gain and return. The main scenario uses the same inputs as the composite case in [the ledger suite](../../../../test/performance-ledger.test.js). This verifies arithmetic and checkpoint handling on synthetic inputs. It does not validate live data, device presentation, or all accounting cases.

## Cross-engine check of fee-inclusive trades

Starting with KES 1,000 cash, buy five shares for KES 505 including charges, receive a KES 10 dividend, and sell two shares for KES 238 net of charges. Closing cash is KES 743. The position engine returned three shares, KES 303 remaining cost, KES 36 realised gain and KES 57 unrealised gain at KES 120 per share. These gains plus the dividend total KES 103. The performance ledger independently returned KES 103 gain and 10.3% return over the same period with no external flows. No separate fee event was added for charges already included in trade totals. Both engines ran locally in Node. This does not exercise client adapters or imply that display and ledger contracts match across other cases.

## Important limitations

- The NSE price history in the main app is a collection of dated observations and may contain mixed sources, stale symbols, manual app screenshots and synthetic examples. The `observedSessions` helper rejects invalid/non-positive quotes and applies date/source rules, but a session calendar and survivorship-complete universe are not established by this module alone.
- The inspected indicators are mostly price changes rather than total returns. Dividends, splits, suspensions, corporate-action adjustments, transaction costs and liquidity are not consistently modeled in these market signals. Non-representable changes now produce explicit status/coverage fields, but provider-level plausibility checks and UI interpretation of those states remain unverified.
- No look-ahead issue was found in the prior-high breakout threshold or issuer-radar baseline construction. That is a scoped static conclusion, not a repository-wide backtest audit.
- No backtest performance, walk-forward validation, multiple-testing correction, benchmark adequacy assessment, or real-data statistical reproducibility study was conducted.
- Order sizing and reward/risk outputs are deterministic scenario calculations with explicit fee inputs; they do not model execution probability, slippage except in order-book fill, or a recommendation policy.

## Conclusion

The reviewed algorithms expose useful coverage states and handle missing/constant inputs explicitly. They should be presented as descriptive research tools, not forecasts or validated trading signals. P02 has not completed an independent quantitative validation of all research modules or all corporate-action/market-data edge cases.
