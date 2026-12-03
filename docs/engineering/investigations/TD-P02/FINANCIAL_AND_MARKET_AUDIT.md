# Financial and Market-Data Audit — Initial Pass

## Financial algorithms found

| Algorithm | Location | Method / unit notes | Investigation state |
|---|---|---|---|
| Portfolio position and average cost | `public/js/calc.js` | Buys add `trade.total` to cost; sells remove proportional average cost and realize proceeds less cost-out; money values are KES numeric amounts | Source traced; test suite includes average-cost sale checks; exhaustive edge cases pending |
| Portfolio account summary | `public/js/calc.js` | Holdings value + cash; estimated last-trade mark when quote missing; exit fee assumption defaults to 1.6%; net liquidation/PL shown separately | Source traced; assumption/provenance/UI audit pending |
| Daily change and concentration | `public/js/calc.js` | Uses current quote change for priced holdings and excludes missing changes; concentration HHI uses portfolio holding weights | Source traced; methodology/audience communication audit pending |
| Performance return ledger | `scripts/performance-ledger.js` | Stores amounts in minor units; end-of-day events; external deposit/withdrawal weighting; `modified_dietz_end_of_day_flows`; requires opening statement and priced endpoints; explicitly flags statement mismatch, missing quote, invalid inventory/cash and unsupported fractional split | Source and existing tests inspected; manual sample below; independent scenario matrix incomplete |
| Decimal rounding | `scripts/money.js` | Parses decimal spelling, uses `BigInt` for scaled rounding; negative exact ties round away from zero; rejects unsafe integer results | Source traced; focused tests previously passed; wider range analysis pending |
| Market breadth/technical indicators | `central-intelligence/indicators.mjs`, `scripts/research/market.js`, other research modules | Date/session/provenance-aware market analysis and technical summaries | Module inventory only; methodology and statistical leakage audit pending |

## Dashboard calculation catalogue addendum

Source review of the complete exported `public/js/calc.js` surface adds these calculation families to the catalogue above. Amounts remain KES numeric values unless a field is explicitly a percentage or share count.

| Calculation | Source rule and denominator | Boundary or interpretation |
|---|---|---|
| Position accounting | Chronological trades; buys add quantity and fee-inclusive `total` to average-cost basis; sells remove proportional basis and add net sale `total` less basis removed to realized P/L. | Requires valid inventory and well-formed trades. The function itself does not reject oversells; traced import validation is a separate guard. |
| Account summary | Account value is holdings at selected marks plus cash. Net liquidation is holdings × (1 − configured exit-fee fraction); the default is 1.6%. | Cash is not reduced by the hypothetical exit cost. The default is an assumption, not a quoted tariff. |
| Daily change | Sum of shares × absolute per-share change for positions that have one. Percent denominator is the prior value of only those included positions. | Unpriced-change positions are excluded and returned by ticker; the result is not total-account daily return. |
| Concentration and sector exposure | HHI is the sum of squared market-value weights among holdings; effective number is 1/HHI. Sector exposure groups holdings, then appends positive cash as a separate category. | The holdings HHI excludes cash; cash is not included in the category ordering calculation. |
| Historical value and daily comparison | Snapshot values use trade history through the snapshot date. The daily comparator requires positive marks and, when timestamped, an observation whose Nairobi date matches the snapshot. | Main `valueSeries` does not apply the daily comparator's explicit stale-date check; cross-platform/source coverage differences are documented separately in F-19. |
| Dividends and scenarios | Dividend display projects the prior stored annual ex/pay dates one year forward, multiplies current shares by historical amount, and applies the saved withholding rate. Scenario paths linearly ramp each holding's configured shock over the selected month count and add configured net dividends at `payMonth`. | Forecast-like illustrations derived from prior fixture records, not issuer-confirmed future payments. Eligibility, future events, fractional entitlements, fee interaction and zero-month input behavior need additional validation. |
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

## Additional split and dividend arithmetic check

Three one-off synthetic cases exercised `scripts/performance-ledger.js` and were independently reconciled by hand. A 3-for-2 split of two shares, with the endpoint quote changing from KES 10 to KES 20/3, kept both endpoint equity values at KES 20 and returned zero gain. A KES 10 cash dividend on two unchanged shares moved endpoint equity from KES 20 to KES 30; the ledger reported KES 10 gain and 50% return. With an opening statement on the prior day, a KES 10 deposit on the first reporting date and a KES 20 withdrawal on the last reporting date produced start equity KES 110, end equity KES 90, net external flow −KES 20, zero gain and zero return. This matches the end-of-day convention in which the first date sets starting capital and a final-date withdrawal has zero flow weight.

These are narrow checks of explicit user-entered ledger events. They do not establish issuer event eligibility, historical quote adjustment, fractional entitlement handling, dividend withholding or production inputs. `ios/ZiidiAssist/Services/CorporateActionsService.swift` is outside the Xcode app target, as documented in the native source map; it is not evidence that the built app automatically adjusts market history for corporate actions.

## Market-data path

`scripts/market-data.js` declares MansaAPI and RapidAPI NSE adapters, chooses RapidAPI when `RAPIDAPI_NSE_KEY` is configured, normalizes/validates timestamps and symbols, uses a 30-minute cache and 10-second request timeout, shares public quote cache, and records provider/source/as-of/cached-at provenance. Source tests cover adapter normalization, provider preference, stale/failed upstream behavior and per-account market history. Provider availability does not establish a licensed, fresh, or complete feed in production.

**Recorded founder selection:** RapidAPI NSE, $0 plan and redistribution rights were selected/confirmed in project notes. **Not independently verified:** current provider terms, key presence/value, actual runtime success, coverage, quotas, price redistribution scope, or production freshness. No secret value was read.

## Initial account data and FX display

- The Worker `ensureData()` path seeds the designated `OWNER_ID` rows from bundled `public/data/portfolio.json` and `public/data/prices.json`, using `INSERT OR IGNORE` so a deploy does not replace existing rows. The Node owner path serves the corresponding shared `public/data` files.
- A non-owner account is initialized with zero cash, no trades, and no account-specific snapshot quotes. Its prices record is copied from the shared reference fixture, then `watch` is emptied and an explicitly empty “No account prices yet” snapshot is added. Node and Worker implement the same initial shape. Thus “new account starts empty” is established for these code paths; the bundled owner fixture is a distinct, populated starting state.
- The checked price fixture says its data was last updated 2026-11-02, with USD/KES and EUR/KES rates dated 2026-10-09. As of the P02 investigation date, 2026-12-02, these values are dated reference data unless the user account has refreshed them. Web UI can convert displayed KES values to USD/EUR by dividing by the stored KES-per-unit rate and labels the rates “indicative” with the as-of date. This is display conversion, not multi-currency ledger accounting. Native views receive the same rates/date as evidence, but no end-to-end equivalence test was performed.
- `public/js/calc.js` treats missing quote prices as estimated last-trade marks and marks them in its output; page text also describes the estimate. The current source therefore has an explicit estimate path, but no claim is made that every chart/export preserves quote age and FX provenance.

## Calculation input invariants

`buildPositions()` in `public/js/calc.js` is a pure calculation routine and assumes a valid trade ledger. For a sell it caps cost-out at the remaining position but subtracts the full requested quantity; malformed oversells can therefore create a negative internal position and are omitted from displayed rows. The traced write path in `scripts/mpesa-import.js` checks historical share balances before accepting a sale, including later sales for backdated entries. No general portfolio-edit API was found in the traced route families. This is an input invariant to preserve and test at every future ingestion path, not evidence that the checked active import currently accepts an oversell.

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

## Provider and media provenance follow-up

The provider inventory now distinguishes quote-price providers from the issuer/news research corpus and its media. `scripts/market-data.js` contains MansaAPI and RapidAPI NSE adapters and records provider/source/as-of/cache timestamps. The checked founder selection for RapidAPI's $0 plan is documentation, not evidence that a key is configured or that current plan terms permit the app's display and caching. No provider request was made.

Central Intelligence source configuration names official Kenyan institutions (NSE, CBK, CMA, KNBS and National Treasury) for primary materials and separately names commercial publishers for RSS/news. `central-intelligence/logos/sources.json` labels some company art as issuer-site, issuer-filing or market-provider, but does not contain a per-asset license field; several market-provider logos resolve to TradingView-hosted assets. A source/page URL and a freshness timestamp do not by themselves establish reproduction rights. The compiled iPhone research API rejects redirects and constrains JSON responses; `MarketNews` filters article and image hosts. The repository also contains other `AsyncImage` call sites that need a complete caller-by-caller attribution and host review.

Public-document indexing is a separate, currently unconnected utility. `scripts/document-indexer.js` follows redirects, reads a full body into memory, rejects private-upload metadata and defaults license status to `unknown`. Treat it as disabled until a caller, destination policy, response-size limit and rights review are established. This review broadens static data provenance coverage; deployed entitlement, freshness, provider key, redistribution rights and complete media presentation remain unresolved under criterion 17.
