# Cross-platform Financial and Product Contracts

This comparison covers the principal browser and iPhone paths in product revision `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`. The iPhone adapter was exercised in Node’s VM. Swift rendering, JavaScriptCore runtime behaviour and current device workflows remain unverified.

| Contract | Web | iPhone and server | Assessment |
|---|---|---|---|
| Current positions, account value and cost | Selects the latest nonempty snapshot and uses shared average-cost and valuation functions. | The iPhone adapter selects the same type of snapshot and uses the same functions. Node and Worker share the domain modules used by their research routes. | A 10-share synthetic position plus KES 100 cash matched at KES 240 with a KES 14 latest mark. Missing quote approximations are distinct from dated history. |
| Daily change coverage | Shared change helper needs an absolute per-share change. | The iPhone adapter derives an absolute change from percentage-only input before calling the helper. | F-12 reproduces different coverage under the same saved quote. |
| Share value chart and replay | The main history chart filters to API snapshots outside demo mode and rejects estimated values. React’s comparison card uses all dated nonempty snapshots and rejects explicitly stale quote dates. | iPhone replay uses its market-source allowlist and rejects explicitly stale quote dates. The performance ledger also rejects stale endpoint quotes. | F-19 records stale quotes plotted in the main web chart. An additional synthetic case shows the web daily card includes a manual source excluded by iPhone replay. Source selection therefore can also change the latest comparison date. |
| Fees and dividend assumptions | Browser settings can override exit fee and withholding assumptions locally. Scenario window comes from portfolio assumptions. | The adapter reads the saved assumptions and projects upcoming dividends over six months. | Displayed fee estimates and dividend totals can legitimately differ when settings or horizons differ. Persisted portfolio arithmetic is shared. |
| Currency | Selected rates convert presentation values from stored KES. The source panel shows the rate date. | The portfolio overview can convert the account total using a positive dated rate. Nearby cash and holdings lines stay in KES. | Same rate basis with different display scope. Financial source values remain in KES. |
| Quote refresh and account mode | Connected browser can request a provider refresh while visible when configured. Demo uses a separate storage namespace. | The iPhone reloads saved data on foreground return and requests quotes on explicit refresh. It also distinguishes personal, sample and connected data. | F-10 records the unstarted polling helper. Refresh cadence and source state can affect what the clients show. |
| Records and financial masking | Browser trade export and statement operations have separate entry points. Privacy opens a temporary screen shield. | iPhone has filtered trade export, local ledger backup, connected performance and journal screens, and a persistent masking preference. | Coverage differs. F-13 concerns reachable iPhone detail screens that bypass that preference. |

## F-19. Web share history plots a stale quote as complete coverage

A synthetic position had 10 shares and two provider observations. The first quote was KES 10 and dated to its snapshot. The second snapshot was dated January 2 but contained a KES 12 quote observed January 1. The main web history function returned KES 100 and KES 120, since it checks for estimated prices and accepts an available numeric quote. Its caller labels plotted observations complete API snapshots. The same January 2 item was missing in React daily comparisons and iPhone replay. The performance ledger rejected it as an endpoint and withheld return. A Jan 1 22:00 UTC observation was accepted for Jan 2 by daily comparisons because it belongs to Jan 2 in Nairobi.

The test used the real calculation functions and iPhone JavaScript adapter with synthetic inputs. Browser and iPhone rendering were not exercised. The found difference is in saved-history coverage and could make the same session appear available or missing across screens. [Findings register](TECHNICAL_FINDINGS.json)

The existing command `node --test test/calc.test.js test/ios-assistant-evidence.test.js` passed 20 of 20 tests. The mixed-source and stale-market case above was checked separately. [Financial audit](FINANCIAL_AND_MARKET_AUDIT.md) · [Native lifecycle audit](NATIVE_ASYNC_LIFECYCLE_AUDIT.md)

## F-12. Daily-change coverage controls

A local Node check compared the shared browser calculation with the iPhone JavaScript adapter in a VM. The synthetic position held 10 shares at a prior mark of KES 20. Both engines reported a KES −20 move and −10% when given a current KES 18 quote with absolute change of KES −2 per share. With the equivalent percentage-only quote, the browser excluded the holding while the iPhone adapter derived the same KES −20 move and included it.

Two negative controls agreed. Both excluded the holding from daily-change coverage when the only change field was −100% alongside a positive current price, and when the quote was absent. The calculation returns zero aggregates when no holdings contribute, so consumers must preserve count and exclusions to distinguish missing movement evidence from a measured zero move. A last-trade valuation estimate does not supply daily-change evidence.

All four synthetic assertions passed. This narrows F-12 to equivalent quote representations in the checked cases. It does not establish parity for contradictory absolute and percentage fields, provider normalization, or live browser and iPhone rendering.
