# Financial and Market-Data Audit — Initial Pass

## Financial algorithms found

| Algorithm | Location | Method / unit notes | Investigation state |
|---|---|---|---|
| Portfolio position and average cost | `public/js/calc.js` | Buys add `trade.total` to cost; sells remove proportional average cost and realize proceeds less cost-out; money values are KES numeric amounts | Source traced; test suite includes average-cost sale checks; exhaustive edge cases pending |
| Portfolio account summary | `public/js/calc.js` | Holdings value + cash; estimated last-trade mark when quote missing; exit fee assumption defaults to 1.6%; net liquidation/PL shown separately | Source traced; assumption/provenance/UI audit pending |
| Daily change and concentration | `public/js/calc.js` | Uses current quote change for priced holdings and excludes missing changes; concentration HHI uses portfolio holding weights | Source traced; methodology/audience communication audit pending |
| Performance return ledger | `scripts/performance-ledger.js` | Stores amounts in minor units; end-of-day events; external deposit/withdrawal weighting; `modified_dietz_end_of_day_flows`; requires opening statement and priced endpoints; explicitly flags statement mismatch, missing quote, invalid inventory/cash and unsupported fractional split | Source and existing tests inspected; manual sample below; independent scenario matrix incomplete |
| Decimal rounding | `scripts/money.js` | Parses decimal spelling, uses `BigInt` for scaled rounding; negative exact ties round away from zero; rejects unsafe integer results | Source traced; focused tests previously passed; wider range analysis pending |
| Market breadth/technical indicators | `central-intelligence/indicators.mjs`, `scripts/research/market.js`, other research modules | Date/session/provenance-aware market analysis and technical summaries | Source traced; synthetic return-overflow and correlation-scaling regression now passes; methodology and statistical leakage audit pending |

## Dashboard calculation catalogue addendum

Source review of the complete exported `public/js/calc.js` surface adds these calculation families to the catalogue above. Amounts remain KES numeric values unless a field is explicitly a percentage or share count.

| Calculation | Source rule and denominator | Boundary or interpretation |
|---|---|---|
| Position accounting | Chronological trades; buys add quantity and fee-inclusive `total` to average-cost basis; sells remove proportional basis and add net sale `total` less basis removed to realized P/L. | Requires valid inventory and well-formed trades. The function itself does not reject oversells; traced import validation is a separate guard. |
| Account summary | Account value is holdings at selected marks plus cash. Net liquidation is holdings × (1 − configured exit-fee fraction); the default is 1.6%. | Cash is not reduced by the hypothetical exit cost. The default is an assumption, not a quoted tariff. |
| Daily change | Sum of shares × absolute per-share change for positions that have one. Percent denominator is the prior value of only those included positions. | Unpriced-change positions are excluded and returned by ticker; the result is not total-account daily return. |
| Concentration and sector exposure | HHI is the sum of squared market-value weights among holdings; effective number is 1/HHI. Sector exposure groups holdings, then appends positive cash as a separate category. | The holdings HHI excludes cash; cash is not included in the category ordering calculation. |
| Historical value and daily comparison | Snapshot values use trade history through the snapshot date. The daily comparator requires positive marks and, when timestamped, an observation whose Nairobi date matches the snapshot. | Main `valueSeries` does not apply the daily comparator's explicit stale-date check; cross-platform/source coverage differences are documented separately in F-19. |
| Dividends and scenarios | Dividend display projects the prior stored annual ex/pay dates one year forward, multiplies current shares by historical amount, and applies the saved withholding rate. Scenario paths linearly ramp each holding's configured shock over the selected month count and add configured net dividends at `payMonth`. | Forecast-like illustrations derived from prior fixture records, not issuer-confirmed future payments. Zero-month and invalid-horizon handling is now covered; issuer eligibility, future events, fractional entitlements, fee interaction and broader scenario methodology remain unvalidated. |
| Sensitivity and P/L bridge | Sensitivity applies one percent move to the largest holding and another to the remaining holdings, then divides the resulting delta by account value. The waterfall adds pre-fee price P/L and subtracts recorded fees. | Sensitivity's `pct` is versus total account value, including cash; it is not a probability or forecast. |

This addendum completes a broader **source catalogue**, not validation of the displayed business assumptions or every input boundary. The 1.6% exit-cost default, 5% default dividend withholding, stale/estimated price handling, cross-client historical coverage and market-data corporate-action adjustments remain matters for independent methodology and user-facing evidence review.

## Manual arithmetic spot-check

The existing ledger test fixture starts with KES 100 cash and 10 shares at KES 10 (KES 200 total equity). It records a KES 100 deposit halfway through a 10-day window, KES 5 dividend, KES 1 tax, KES 1 fee, KES 20 withdrawal at period end, a 2:1 split, and sells 2 shares for KES 11. Ending cash is KES 194; ending 18 shares marked at KES 6 are KES 108, so ending equity is KES 302. Net external flow is KES 80, therefore gain is KES 302 − KES 200 − KES 80 = KES 22. Under this code's end-of-day weighting, the mid-period deposit contributes KES 50 weighted capital and period-end withdrawal contributes zero; denominator KES 250 gives 8.8%. This matches the asserted test result. It is a bounded arithmetic spot-check, not an independent audit of every accounting convention.

## Independent synthetic checks

- **Average cost and partial sale.** Buy 10 shares for KES 102 total, buy another 10 for KES 142, then sell 5 for KES 79 net. Average cost before sale is KES 12.20. The sale removes KES 61 of cost and realizes KES 18, leaving 15 shares at KES 183 cost. Marked at KES 22, holdings are KES 330. With KES 50 saved cash the account value is KES 380. The shared calculation returned those values.
- **Daily move across clients.** The same KES 22 quote reports a 10% change with no absolute change field. The implied prior mark is KES 20, so 15 shares moved KES 30. The iOS JavaScript adapter returned KES 30 and 10%. The web calculation path passed the raw quote into the shared function, which excluded the holding and returned zero contributing positions. This difference is recorded as F-12. The comparison executed both JavaScript paths in Node.
- **Withdrawal, income and stale endpoint mark.** Starting equity is KES 200 with KES 100 cash and 10 shares at KES 10. Withdraw KES 40 on day 2 of a 10-day window and receive KES 2 in dividends on day 8. The end mark of KES 11 gives ending equity of KES 172. Net external flow is −KES 40, so gain is KES 12. Weighted capital is KES 168 (200 − 40 × 8/10), giving 7.142857%. The ledger returned 1,200 minor units and that return. Moving the end quote’s observation date one day earlier produced `missing_endpoint_quotes` with no numeric gain or return.

## Trade planning and order book spot checks

Three synthetic cases exercised the real research handler. Hand arithmetic and the outputs matched.

| Case | Expected and observed result |
|---|---|
| Position size with entry KES 10, exit at a KES 8 stop, 2% fee each way, KES 12 risk budget and KES 40 cash | Entry cost KES 10.20 per share and net stop proceeds KES 7.84 give KES 2.36 risk per share. Risk permits 5 shares and cash permits 3, so the model selects 3 with KES 7.08 modeled stop loss. |
| Preview a sale of 6 shares at KES 10.01 with a 1.5% fee, 5 shares held and KES 40 cash | Gross KES 60.06, rounded fee KES 0.90 and projected cash KES 99.16. The result flags unavailable inventory because the projection would leave −1 share. |
| Model a sale of 5 shares against two bids for 2 at KES 10 and 2 at KES 9 | The web liquidity function and research handler fill 4 shares, leave 1 unfilled and yield KES 38 gross. Against a KES 11 reference, the web model reports KES 6 shortfall on the filled quantity. |

These cases check sizing constraints, cent rounding, sell inventory flags and matching partial-depth arithmetic. Broader corporate-action coverage and cross-platform financial cases remain partial.

## Additional financial calculation families and explicit exclusions

| Family | Source method | Status and boundary |
|---|---|---|
| Order-book fill estimate | `scripts/research/index.js` filters finite positive-price levels with positive safe-integer sizes, sorts offers ascending for buys or bids descending for sells, consumes requested quantity across levels and returns partial fill, remaining shares, gross value and average fill price. | A deterministic estimate against a captured book; it does not model queue priority, hidden liquidity, market impact, fees, latency or a broker execution. Accepted `size * price` and accumulated gross lack an explicit finite/range guard, so extreme finite inputs can overflow output arithmetic. Broader input and market validity are unverified. |
| Order preview | Converts assumed gross trade value and fee percentage to minor units, adjusts cash and share inventory by side, and reports affordability and inventory availability. | A hypothetical projection, not order placement or settlement; pricing, fee completeness and broker behavior are unverified. |
| Native backtest service (dormant/outside configured app target) | `ios/ZiidiAssist/Services/BacktestService.swift` contains buy-and-hold and moving-average-crossover routines with return, drawdown and trade summaries. | Catalogued as present but not established as current product behavior. F-28 records incorrect drawdown and win-rate calculations and checked-source type errors; see the diagnostic evidence above. Do not rely on these outputs. |

Together with the main dashboard table, research methods and performance-ledger entry above, this records the known calculation families located during this source review. It does not claim that every repository path or deployed service was exhaustively searched, nor that any method is financially valid. Independent calculation checks, assumptions, data validity and wider coverage remain open under criteria 19–20.

## Numerical-range check for market research

A synthetic finite-positive quote pair (`1e-308` → `1e308`) previously made momentum serialize its infinite percentage as `null` while reporting `status: "ok"`. Breadth/movers and relative-strength used the same unguarded return helper; correlation also squared large finite returns before normalization. Opportunity Radar's even-length median could overflow while averaging two finite extreme returns, and a later synthetic case overflowed the standardized MAD score while producing `anomalyScore:null` and `unusual:false`. The research calculations now expose `numeric_out_of_range` or `partial_numeric_coverage`, scale returns before Pearson covariance, use an overflow-safe median midpoint, and attach per-row `anomalyStatus` values when the score is not computable. The iPhone renderer presents explanatory status text in source. The latest focused alpha/research suites pass 26/26 and the combined alpha/research/market-data set passes 35/35. This is robustness against malformed/extreme numeric input, not a market-data validity rule or evidence that these prices are plausible for NSE; native type checking and device rendering remain open.

## Additional split and dividend arithmetic check

Three one-off synthetic cases exercised `scripts/performance-ledger.js` and were independently reconciled by hand. A 3-for-2 split of two shares, with the endpoint quote changing from KES 10 to KES 20/3, kept both endpoint equity values at KES 20 and returned zero gain. A KES 10 cash dividend on two unchanged shares moved endpoint equity from KES 20 to KES 30; the ledger reported KES 10 gain and 50% return. With an opening statement on the prior day, a KES 10 deposit on the first reporting date and a KES 20 withdrawal on the last reporting date produced start equity KES 110, end equity KES 90, net external flow −KES 20, zero gain and zero return. This matches the end-of-day convention in which the first date sets starting capital and a final-date withdrawal has zero flow weight.

These are narrow checks of explicit user-entered ledger events. They do not establish issuer event eligibility, historical quote adjustment, fractional entitlement handling, dividend withholding or production inputs. `ios/ZiidiAssist/Services/CorporateActionsService.swift` is outside the Xcode app target, as documented in the native source map; it is not evidence that the built app automatically adjusts market history for corporate actions.

For criterion 19, these examples join the selected independently checked calculations above: arithmetic and local execution on synthetic fixtures, not a complete audit of every financial path. The dormant F-28 backtest is a diagnosed defect and is excluded from verified calculations. Criterion 20 remains partial for market-data and quantitative-method validation.

## Market-data path

`scripts/market-data.js` declares MansaAPI and RapidAPI NSE adapters, chooses RapidAPI when `RAPIDAPI_NSE_KEY` is configured, normalizes/validates timestamps and symbols, uses a 30-minute cache and 10-second request timeout, shares public quote cache, and records provider/source/as-of/cached-at provenance. Source tests cover adapter normalization, provider preference, stale/failed upstream behavior and per-account market history. A Worker route test now verifies provider request headers, shared cache/archive contents and tenant-data boundaries with a stubbed feed. Provider availability does not establish a licensed, fresh, or complete feed in production.

**Recorded founder selection:** RapidAPI NSE and a $0 plan were selected in project notes. **Not established by that selection:** an explicit data redistribution grant, current subscription entitlement, key presence/value, actual runtime success, coverage, or production freshness. The current review records MansaAPI's financial-product/AI licence distinctions; the RapidAPI listing view did not expose a verifiable current quota, and provider/NSE downstream rights remain unverified. See the [refreshed source register](OUTBOUND_INTEGRATIONS.md#publisher-government-source-and-artwork-rights-register-code-inventory-and-public-pages-checked-2026-12-11). No secret value was read and no provider request was made.

## Initial account data and FX display

- The Worker `ensureData()` path seeds the designated `OWNER_ID` rows from bundled `public/data/portfolio.json` and `public/data/prices.json`, using `INSERT OR IGNORE` so a deploy does not replace existing rows. The Node owner path serves the corresponding shared `public/data` files.
- A non-owner account is initialized with zero cash, no trades, and no account-specific snapshot quotes. Its prices record is copied from the shared reference fixture, then `watch` is emptied and an explicitly empty “No account prices yet” snapshot is added. Node and Worker implement the same initial shape. Thus “new account starts empty” is established for these code paths; the bundled owner fixture is a distinct, populated starting state.
- The checked price fixture says its data was last updated 2026-11-02, with USD/KES and EUR/KES rates dated 2026-10-09. As of the P02 investigation date, 2026-12-02, these values are dated reference data unless the user account has refreshed them. Web UI can convert displayed KES values to USD/EUR by dividing by the stored KES-per-unit rate and labels the rates “indicative” with the as-of date. This is display conversion, not multi-currency ledger accounting. Native views receive the same rates/date as evidence, but no end-to-end equivalence test was performed.
- `public/js/calc.js` treats missing quote prices as estimated last-trade marks and marks them in its output; page text also describes the estimate. The current source therefore has an explicit estimate path, but no claim is made that every chart/export preserves quote age and FX provenance.

## Calculation input invariants

`buildPositions()` in `public/js/calc.js` is a pure calculation routine and assumes a valid trade ledger. For a sell it caps cost-out at the remaining position but subtracts the full requested quantity; malformed oversells can therefore create a negative internal position and are omitted from displayed rows. The traced write path in `scripts/mpesa-import.js` checks historical share balances before accepting a sale, including later sales for backdated entries. No general portfolio-edit API was found in the traced route families. This is an input invariant to preserve and test at every future ingestion path, not evidence that the checked active import currently accepts an oversell.

## Scenario-path arithmetic spot check

An independent synthetic case checks the linear endpoint-shock and dividend timing in `public/js/calc.js::scenarioPath()`. Two shares marked at KES 100, a −10% endpoint shock over two months, KES 30 constant cash, and a KES 9.50 already-net dividend with `payMonth: 2` produce holdings of KES 200, 190 and 180 at months 0, 1 and 2. Cumulative dividends are KES 0, 0 and 9.50; account values are therefore KES 230, 220 and 219.50. `test/calc.test.js` asserts month, holdings, dividend, total and account outputs. A follow-up also verifies that a zero-month horizon gives one finite baseline row (including an event with `payMonth: 0`) and that negative, fractional, NaN and infinite horizons return no rows. The focused calculation suite passes 23/23. The zero-horizon boundary was not found through current app settings, which use six months and have no setter. These cases verify formula wiring and event inclusion only; they do not validate linear-path plausibility, forecast probability, issuer dividend eligibility or withholding inputs.

## Fee-size aggregation arithmetic spot check

The fee-size view averages by total gross, not by order percentage: two small paid orders with KES 100/1 fee and KES 200/4 fee yield KES 5 ÷ KES 300 = 1.6667%; large orders KES 1,000/15 and KES 2,000/20 yield KES 35 ÷ KES 3,000 = 1.1667%. The implementation includes rows only when `fee > 0.005`. The test passes synthetic trade totals through `feeStats()` and `feeBySize()`, excludes zero-fee and rebate rows, and adds a direct KES 0.005 fee row; unchanged band results verify that the strict positive threshold excludes that exact boundary. This confirms aggregation semantics for synthetic records, not whether trade records reflect a broker tariff or whether fees are complete.

## Material unanswered financial questions

- Are ledger opening/checkpoint semantics and trade fees/taxes consistent with the separate average-cost dashboard ledger?
- Does quote carry-forward preserve stale/fresh state everywhere; which views display estimated marks and source dates?
- Are split fractional entitlements, issuer dividend eligibility, withholding assumptions, FX conversions and non-KES portfolios supported correctly?
- Does Modified Dietz include accrued dividends and all fees as investment return consistently with stated user expectations?
- What exact source supports the hardcoded/default exit fee and withholding tax assumptions, and are they configurable/dated?
- Do scenarios, technical indicators and backtests avoid look-ahead bias and clearly label synthetic/demo data?
- Does the owner’s bundled populated fixture remain appropriate for the deployed owner account, and is its dated FX/reference content refreshed before presenting converted amounts?

No financial advice, future return, live quote, or methodology correctness claim is certified by this partial audit.

## Execution boundary

The traced research tools `book-fill` and `order-preview` calculate modeled fills/cash/share effects. The monitor imports order reports and stores revisions/reconciliation state. No live broker order-placement route was found in the inspected route families. This is a static scope finding, not proof that no external deployment component exists.

## Dormant Swift backtest source (F-28)

`ios/ZiidiAssist/Services/BacktestService.swift` is not included in the configured iOS app target and no app caller was found, so these calculations are not established current product behavior. `buyAndHold` computes global max-minus-min of the provided values and labels it drawdown, without ordered peak-to-later-trough analysis or the held share count. With KSh 500, ten shares, and prices KSh 50 → 100 → 75, the held equity is KSh 500 → 1,000 → 750, so the peak-to-trough loss is KSh 250 (25%); the method reports the KSh 50 price range and a 50% ratio. On KSh 100 → 80 → 120 → 110, it also counts an earlier low as if it occurred after the later high. `movingAverageCrossover` reports execution-leg count as trade count and divides the number of sell legs by all legs for win rate; with fast=1, slow=2 and prices `[1, 2, 4, 4, 1, 1]`, a losing buy-at-4/sell-at-1 round trip reports 2 trades and a 50% win rate. Direct typechecking of the checked source fails on public/internal access mismatches and unqualified nested trade types. An isolated temporary copy with compile-only shims executed the existing calculations and reproduced the incorrect KSh 50 / 50% drawdown and two-leg / 50% win-rate outputs for the losing round trip. This is diagnostic evidence only; it is not an app-target build or current product behavior. Keep the service outside user-facing claims until a product-approved methodology and verified fixtures cover position equity, trade pairing, costs, corporate actions and source data. See [F-28](TECHNICAL_FINDINGS.json).

## Provider and media provenance follow-up

The provider inventory distinguishes quote-price providers from the issuer/news corpus and media. `scripts/market-data.js` contains MansaAPI and RapidAPI NSE adapters and records provider/source/as-of/cache timestamps. On 2026-12-11, MansaAPI's current licensing page distinguished ordinary display/runtime retrieval from professional financial-research/analytics and AI/model-training use; the Platform / AI licence is specified for AI research products sold to investors or financial firms. Written classification for FIOS and account entitlement remain unknown. RapidAPI's current pricing page was reachable but its quota was not verifiable in the research view; its marketplace terms place API-specific rights between provider and consumer. Neither listing establishes an NSE chain of rights or downstream display permission. An earlier 1,440-request/month estimate at one cache miss every 30 minutes per continuously active cache scope is a scenario, not measured usage or a current quota comparison. Main and Central Workers have distinct D1 IDs and both can capture market snapshots, so shared-key usage could aggregate while caches remain separate. No provider request or credential inspection was made. See the [refreshed source register](OUTBOUND_INTEGRATIONS.md#publisher-government-source-and-artwork-rights-register-code-inventory-and-public-pages-checked-2026-12-11).

Central Intelligence source configuration names official Kenyan institutions (NSE, CBK, CMA, KNBS and National Treasury) for primary materials and separately names commercial publishers for RSS/news. `central-intelligence/logos/sources.json` labels some company art as issuer-site, issuer-filing or market-provider, but does not contain a per-asset license field; several market-provider logos resolve to TradingView-hosted assets. A source/page URL and a freshness timestamp do not by themselves establish reproduction rights. The compiled iPhone research API rejects redirects and constrains JSON responses; `MarketNews` filters article and image hosts. The repository also contains other `AsyncImage` call sites that need a complete caller-by-caller attribution and host review.

Public-document indexing is a separate, currently unconnected utility. `scripts/document-indexer.js` follows redirects, reads a full body into memory, rejects private-upload metadata and defaults license status to `unknown`. Treat it as disabled until a caller, destination policy, response-size limit and rights review are established. This review broadens static data provenance coverage; deployed entitlement, freshness, provider key, redistribution rights and complete media presentation remain unresolved release questions under U-14.
