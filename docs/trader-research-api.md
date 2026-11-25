# Trader research API v1

The production Worker and local Node server expose the same read-only research contract. A dashboard session is required. GET /api/v1/research lists tools and input names. POST a JSON object to /api/v1/research/{tool} with the dashboard origin. Requests accept up to 4 KiB. Each response identifies the tool, inputs, account currency, last stored quote date, quote sources and recorded cash date. Account selection comes exclusively from the session.

| Tool | Inputs | Result |
|---|---|---|
| breadth | {} | Advancing, declining and unchanged symbols, with paired and observed universe counts |
| movers | {} | All matched symbols ordered by signed percentage move between the latest two stored sessions |
| momentum | ticker, periods | Price change over the specified stored intervals |
| drawdown | ticker, periods | Largest observed peak-to-trough loss, dates and current fall from the window peak |
| breakout | ticker, periods | Latest observed price against the high and low of the preceding observations |
| relative-strength | ticker, benchmark, periods | Difference between two price returns in percentage points |
| correlation | ticker, benchmark, periods | Pearson correlation over paired adjacent interval returns, with sample count |
| concentration | {} | Holdings HHI, equivalent number of equal-sized positions and weights including cash |
| stress | shockPct, optional ticker | Cash-inclusive equity change after a hypothetical price shock |
| exit-targets | feePct, returnPct | Per-holding break-even and target exit prices using weighted-average entry cost |
| allocation-drift | ticker, targetPct | Gap to target as a currency amount and a signed whole-share count before fees |
| position-size | entry, stop, riskBudget, feePct | Long share count capped by recorded cash and modeled loss at the stop |
| reward-risk | entry, stop, target, feePct | Net reward and risk per share and their ratio |
| book-fill | ticker, side, quantity | Simulated price-level fills, weighted fill price and unfilled quantity from the captured book |
| order-preview | ticker, side, quantity, price, feePct | Gross value, fee estimate, resulting cash and inventory sufficiency |

For example, POST this body to /api/v1/research/position-size.

```json
{"entry":100,"stop":95,"riskBudget":500,"feePct":1}
```

Fees are user-supplied proportional percentages per side. Position sizing and reward/risk model entry and exit fees and assume execution at the supplied stop. Tick rounding, gap risk, queues, fixed broker charges and taxes require separate modeling. Exit targets are mathematical thresholds. Order previews use the supplied fill price. Allocation drift measures a gap and can exceed cash available to fund it.

A period is one interval between stored observation dates. The range is 1–89. Returns use observed prices before dividends or corporate-action adjustments. A week between snapshots counts as one interval. A breadth report covers only symbols present on both dates. Per-symbol observations must match the Nairobi date of the session. Historical provider captures, account screenshots and date-only records can coexist. Book analytics return the original capture label, which may lack an exact date.

Successful calculations can return an explicit data-availability status. Missing held-symbol prices block complete portfolio valuations. Constant return series have undefined correlation. Correlation requires five matched intervals. Invalid inputs return 400, invalid origins 403, unknown tools 404 and unsupported methods on known tools 405. These routes do not place orders or mutate the ledger.

## Architecture and audit findings

The transport adapters own authentication, headers, bounded JSON parsing and private storage access. The shared calculation module owns the input schema and report semantics. Worker reads combine tenant data with archived market sessions. The Node adapter reads the tenant's saved files. A research calculation makes no outbound provider or model calls.

| Area reviewed | Finding and remaining work |
|---|---|
| Quote history | Selecting a single snapshot for an entire date can lose symbols. The research engine merges revisions per symbol, compares timestamps as instants and rejects observations from a different Nairobi date. Existing display and AI paths still have their own historical selection logic. |
| Ledger and import | Reconciliation uses receipt identifiers, a holdings check and optimistic concurrency on the Worker. Import removal now checks subsequent share balances and available cash before applying a reversal. A durable journal of reversals remains outstanding. |
| Valuation | Shared weighted-average cost preserves current dashboard conventions. Monetary totals are still stored as JSON numbers. A versioned migration to integer minor units and explicit fee components is needed for statement-grade accounting. |
| Risk and performance | Snapshot coverage supports price analytics. Reliable total return, historical portfolio equity and attribution need deposits, withdrawals, splits, dividends and trustworthy dates for balances. Current cash and current inventory are marked against the latest available prices. |
| Storage and concurrency | Full per-account JSON documents keep reads simple. Indexed trades and quote observations would reduce whole-document parsing as histories grow. Measure p95 latency and document sizes before changing storage. |
| Authentication and operations | Research uses the existing session and same-origin gates. Both runtimes exercise the same calculation contract. Production restore drills, service-level measurements and end-to-end biometric sign-in require independent verification. |

## Alpha endpoints

The catalog adds an optional `alpha` object containing `tools` and the source `capabilities` array. Existing `tools` remains compatible with deployed forms.

- POST /api/v1/research/radar accepts `{}`. Result contains the two observation dates, union and paired counts, coverage status, source capabilities and rows with ticker, sector, price, signed change, both provider timestamps, source, baseline count, nullable anomaly score and flag.
- POST /api/v1/research/screener accepts `{"query":"gain above 2% and price below 100 KES"}`. It returns the same coverage, matched rows and typed filters. The coverage counts describe the unscreened universe. Accepted criteria are price, gain, loss, absolute move, unusual moves and quoted exact sector. At most four clauses joined with `and` and 180 characters. Invalid rules receive HTTP 400 before reading tenant data.

Both routes use the existing authenticated and origin-checked research adapter. The iPhone evaluates the identical bundled calculation locally. See FINANCIAL_METHODOLOGY.md for assumptions.
