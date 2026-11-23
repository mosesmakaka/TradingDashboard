# Historical portfolio accounting

The Node server and production Worker expose these account-scoped endpoints.

| Endpoint | Behavior |
|---|---|
| GET /api/v1/ledger/entries | Lists the user's historical entries, including corrections. Existing accounts start with an empty journal. |
| POST /api/v1/ledger/entries | Appends an entry. Requires a valid session and matching Origin. Returns 201 for a new entry, 200 for an identical retry and 409 for conflicting data under the same ID. |
| GET /api/v1/ledger/performance?from=YYYY-MM-DD&to=YYYY-MM-DD | Replays the account through both dates, returning end-of-day values, external flows, period earnings and a Modified Dietz percentage. |

## Entering history

Start with an end-of-day statement at or before the desired reporting period. Use actual statement cash and settled whole-share quantities. Historical journal entries support performance reporting. The existing dashboard's current cash field and trade inventory retain their original accounting model. Record a real execution once in the trade ledger. Its recorded total already includes execution fees.

```json
{"id":"stmt-oct-01","type":"opening","date":"2026-10-01","cashMinor":100000,"holdings":{"KPLC":25}}
```

Each subsequent entry needs an id, date and type. Supply minor currency units as integers (100 means KSh 1 in a KES portfolio).

| Type | Additional fields | Effective-date convention |
|---|---|---|
| deposit, withdrawal | amountMinor | Positive amount of external capital moved |
| dividend | ticker, amountMinor | Cash received on payment date. Record gross and a separate tax, or net alone. |
| fee, tax | amountMinor | Separate cash charges. Exclude costs already included in a trade or net dividend. |
| split | ticker, numerator, denominator | Effective before trades that day. A 2-for-1 split has numerator 2 and denominator 1. |
| checkpoint | cashMinor, holdings | Checks end-of-day balances against another statement. An inconsistency blocks the report. |
| classification | receiptId, category | Assigns a reconciled M-Pesa cash receipt to deposit, withdrawal, dividend, fee or tax. Uses its existing amount and date. |
| void | targetId | Cancels an active historical entry and preserves the original for inspection. Submit a replacement with a new ID. Corrections restate earlier periods. |

The opening statement includes all events through its close. Later entries can be backfilled. A stable ID makes client retries safe. Reload and retry with the same ID after a concurrent Worker update. The journal accepts up to 5,000 entries and 512 KiB per account. The separate receipt and trade data remain authoritative for imported amounts. Avoid adding a manual cash entry for an existing reconciled receipt.

## Reading the report

Earnings equal closing equity less opening equity and net deposits. Dividends increase earnings; taxes and fees reduce them. Splits adjust units without creating cash. Both endpoints need same-session observed prices for every open holding. A cash-only endpoint requires no market quote. Unpriced intermediate points retain cash and list the missing symbols. Equity is in minor units and rounds each position to the nearest minor unit.

The percentage divides earnings by opening equity plus weighted external flows. Each flow is weighted by the fraction of calendar days remaining in the period, using the end-of-day convention. A deposit on the closing date therefore has zero weight. The percentage is a period estimate and is not annualized. The report returns the method, statement checks and applicable data gaps. A positive return depends on the accuracy and completeness of submitted statements, transactions and unadjusted historical prices.

The replay stops on unsupported fractional-share splits, negative cash or inventory, failed checkpoints, and unclassified in-period receipts. A missing opening statement or endpoint quote suppresses earnings and percentage. Nonpositive weighted capital suppresses the percentage while preserving the cash earnings figure. Current limitations include a single account currency, whole-share holdings, trade-date settlement and no automatic corporate-action feed.
