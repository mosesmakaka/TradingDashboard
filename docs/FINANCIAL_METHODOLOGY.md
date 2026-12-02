# Financial methodology

Account equity combines holdings market value and cash. The overview distinguishes unrealized gain relative to position cost from the change between recorded price sessions. A change in aggregate holdings value can include purchases and sales. It is insufficient evidence for investment return.

DashboardAdapter supplies daily share valuations through dailyComparisons. Keep absent observations visible as gaps and label the as-of session. Percentage fields passed to a Swift percentage formatter require conversion from percentage points to fractions exactly once. The overview model uses Double for display values. Review rounding at monetary boundaries before adding new accounting operations.

For reconciled period performance, start with an actual opening statement and replay transactions and external flows. Earnings equal ending equity minus starting equity minus net external flows. Modified Dietz divides earnings by opening equity plus time-weighted external flows. End-of-day flows use remaining calendar days divided by total period days. The result is a nonannualized estimate. Missing endpoint quotes suppress the return. Nonpositive weighted capital suppresses the percentage. Ledger cash uses integer minor units. Current constraints include whole shares, a single account currency and trade-date settlement.

See [ledger assumptions and correction rules](performance-ledger.md) and test/performance-ledger.test.js for replay examples.

Renaissance company charts plot positive, finite saved prices in KES per share on a dated scale. Missing observations break the line and date selection resolves to the nearest plotted quote. The preview shows at most 24 observations. Account allocation uses account equity as its denominator and includes cash.

## Document comparisons

Document comparisons require matching period, currency, unit and denominator. Samples may be compared with samples; missing or estimated evidence is shown as unavailable rather than interpolated or promoted to reported.

For Central Intelligence confidence, multiple pieces of evidence are required to reach high confidence; one authoritative reported source alone is medium, and weaker evidence states reduce confidence. Freshness is `live` only when evidence age is strictly less than half its source threshold, `fresh` from that boundary through the threshold, `stale` beyond the threshold, and `unknown` when its publication date is invalid or absent.

## Alpha calculations

Ledger marks multiply the stored decimal price by whole shares, then round once to minor units using decimal half-away-from-zero. Trade totals use the same decimal rule. Order previews round gross to cents, apply the modeled fee to that rounded gross, then calculate cash in minor units. A numeric value whose source was already rounded cannot regain precision during conversion.

Radar pairs the two latest saved Nairobi snapshot dates per ticker, rejecting mismatched quote dates and cross-source pairs. The anomaly baseline uses up to 20 prior adjacent saved-date returns from the same source. The latest move is held out. With at least ten valid baseline moves and a nonzero median absolute deviation, the score is 0.67448975 × (latest percentage move − baseline median) ÷ median absolute deviation. Flag at absolute score ≥ 3.5. Source-less, sparse or zero-dispersion baselines have an unavailable score. This is an exploratory, unadjusted price signal. It cannot establish earnings, causation or a forecast.

Issuer intelligence breadth counts rising, falling and unchanged observations among symbols with comparable prices in the two latest saved sessions from the same source. The unusual count uses the existing Alpha median absolute deviation baseline. Data from an incomplete archive cannot represent the whole exchange. Report title years are discovery metadata. Company financial figures require separately verified reporting periods, units, scope and revisions before publication.

The public market study excludes synthetic and personal ledger quotes. Breadth counts the signed price change across same-provider pairs. The anomaly population only counts pairs with a usable historical baseline. A recheck with an older quote date or fewer comparable observations for the same date retains the better prior analysis and marks it stale. Indexing a new link or a changed title does not establish the disclosure's publication time, financial figures or a reason for a market move.

Central Intelligence shares the saved-quote Radar calculation. Market comparisons require paired prices, matching sources and the two saved session dates. A provider-disabled edition carries no live-price assertion, and screening returns an unavailable response until enough quotes exist. Search indexes classified text and records its date basis. Deal mentions and AI synthesis are evidence summaries.

Logo coverage is measured against company symbols in the dated CMA listing roster and the Quick Mart listing notice. It includes suspended company counters in those sources. Logo coverage does not establish eligibility to trade or current quote availability.

Company event groups use up to 14 days of eligible evidence relative to the saved edition. Evidence shares a ticker and event type, falls within three days of the first group item and shares at least three headline terms and two-thirds of the shorter headline's distinct terms after common words are removed. Conflicting numeric text keeps reports in separate groups when both headlines supply figures. Distinct sources count named issuers and publishers regardless of syndication. Publisher dates describe publication, while the issuer date describes when Central Intelligence first indexed the disclosure. These groupings do not estimate an event's effect on prices.

The native public screener displays the saved quote session returned by Central Intelligence. Screen rows show recorded percentage moves from the API using the app's signed percentage formatting. The public screen remains unavailable when its quote provider has no comparable sessions.

A catalyst carries evidence forward for up to 30 days, within the desk's 40-item storage cap. The state becomes awaiting update after 48 hours without newer evidence. An alert requires new evidence from the last six hours and either a current issuer index entry or distinct current publisher names and headlines. Publisher diversity is a signal of coverage and can include syndication. Conditional scenarios identify what would support or weaken an assessment. Price targets, probabilities and return forecasts require separately validated quote and outcome data.

The feed prioritizes tracked developments and primary documents before related news. Inference notes are eligible only when fresh and linked to matching evidence. The feed can expose an unavailable public quote status without substituting a prediction.

Today describes the existing saved-price movement calculation, the sum of open shares multiplied by their available price changes. It displays excluded holding coverage and the saved quote session. Concentration divides the largest positive holding value by total share value, excluding cash, and labels estimated inputs. Records counts trades by stored date. Archived edition dates, first-indexed dates and publication dates are distinct evidence fields.

## Visual market research lab

Price breadth counts eligible listed counters with two matched KES sessions. Sector moves are unweighted medians. Research counts track distinct source links. One link can cover several sectors. CBK rate differences are basis points and currency differences are shillings per foreign unit, measured from the previous distinct saved source period.

## Mobile research delivery and layout

The fallback CBK table uses the same reference-period and unit validation as the primary table. Active follow-ups require evidence in the displayed seven-day window.

## Vector evidence and Research Lab shell

Vector retrieval does not create or alter a financial fact. Every `SearchResult` retains source URL, published date, `periodFrom`/`periodTo`, authority, license status, explicit `sample|missing|estimated|stale|curated`, `currency`, `unit`, `denominator`, and chunk provenance; unknown values remain null/missing. No period, unit, currency, denominator, source, or value is inferred from semantic similarity. No private account totals are embedded. Comparisons require matching period, currency, unit, denominator, and evidence state; estimated/missing evidence is not promoted to reported. `score` is retrieval relevance only, never investment confidence or a prediction. Page/section anchors and `documentId` link to original evidence. Scanned/image-only documents are `needs_ocr_unavailable`/`missing`, not silently parsed. Sample public fixtures remain labeled sample.

## Agent 5 (2026-11-27; additive)

Cross-agent scaffolding enforces what this record already requires: verify date, unit, denominator, provenance of every metric; explicit sample/missing/estimated/stale; no invented values/periods; document comparisons require matching period, currency, unit, denominator, evidence state; `documentId==evidenceId`; conservative read-only tone; no trade advice/predictions. Synthetic fixtures only; no private account data in fixtures/logs.
