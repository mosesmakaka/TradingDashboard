# Financial methodology

Account equity combines holdings market value and cash. The overview distinguishes unrealized gain relative to position cost from the change between recorded price sessions. A change in aggregate holdings value can include purchases and sales. It is insufficient evidence for investment return.

DashboardAdapter supplies daily share valuations through dailyComparisons. Keep absent observations visible as gaps and label the as-of session. Percentage fields passed to a Swift percentage formatter require conversion from percentage points to fractions exactly once. The overview model uses Double for display values. Review rounding at monetary boundaries before adding new accounting operations.

For reconciled period performance, start with an actual opening statement and replay transactions and external flows. Earnings equal ending equity minus starting equity minus net external flows. Modified Dietz divides earnings by opening equity plus time-weighted external flows. End-of-day flows use remaining calendar days divided by total period days. The result is a nonannualized estimate. Missing endpoint quotes suppress the return. Nonpositive weighted capital suppresses the percentage. Ledger cash uses integer minor units. Current constraints include whole shares, a single account currency and trade-date settlement.

See [ledger assumptions and correction rules](performance-ledger.md) and test/performance-ledger.test.js for replay examples.

Renaissance company charts plot positive, finite saved prices in KES per share on a dated scale. Missing observations break the line and date selection resolves to the nearest plotted quote. The preview shows at most 24 observations. Account allocation uses account equity as its denominator and includes cash.
