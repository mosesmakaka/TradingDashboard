# Trading monitor

Open Account and data → Alerts and broker orders after signing in on iPhone. Create a price-above, price-below, drawdown or position-weight rule. The first eligible provider observation establishes a baseline. Later crossings appear in alert history with their quote timestamps. A rule re-arms after an observation returns to the other side. Drawdown uses the highest observed price since monitoring began. Observations are sampled on the existing weekday market capture and on successful Worker quote refreshes. Concentration uses recorded account cash and holdings; a complete set of prices is required.

## Importing order reports

The Worker accepts cumulative broker order snapshots. There is no verified direct Ziidi Trader account feed in this integration. Transcribe or convert a broker confirmation into the JSON format below. The iOS importer shows a preview before submission. Use the broker's order ID across revisions, and the actual timestamp of each report. Keep trade-ledger bookings separate to prevent double counting.

```json
[{"id":"EXAMPLE-01","ticker":"KPLC","side":"buy","status":"partial","quantity":100,"filled":25,"remaining":75,"reservedMinor":172500,"averagePriceMinor":2280,"feesMinor":900,"updatedAt":"2025-01-14T12:40:00+03:00"}]
```

All currency fields are integer Kenyan cents. Provide the remaining buy reservation from the broker. Status can be open, partial, filled, cancelled, expired or rejected. Fees and average execution price are cumulative. A terminal report releases the reservation. Following an open order displays recorded fills and the broker timestamp on the Lock Screen and Dynamic Island. Reopening or refreshing the monitor updates existing activities. Without remote push, a closed app receives no background order updates.

## Private Worker routes

GET /api/v1/monitor returns the signed-in user's rules, the latest 100 crossings, latest imported order states, and aggregate imported reservations. GET /api/v1/monitor/revisions?id=ORDER_ID returns that order's dated revision history. POST /api/v1/monitor/orders/import accepts an object containing the orders array. A duplicate submission is idempotent. Invalid or conflicting batches are rejected atomically. These endpoints record reports only. They do not transmit instructions to a broker.

POST /api/v1/monitor/rules accepts id, ticker, kind and threshold. Valid kinds are above, below, drawdown and concentration. /rules/remove accepts id. /device registers an APNs token with an optional orderId for ActivityKit. Mutations require the active account's session and matching Origin.

## Apple delivery

Production remote delivery requires a push-enabled signing profile for com.ziidiassist.portfolio, the Connected build configuration, and Worker secrets APNS_KEY_P8, APNS_KEY_ID and APNS_TEAM_ID. Configure APNS_ENV as sandbox or production to match the installed profile. The ordinary Debug build supports in-app history and locally updated Live Activities. A provider key should only be set through Cloudflare's secret store. The Worker retries queued deliveries every five minutes while they are valid; price polling retains the original schedule. Device subscriptions are bound to an active credential. Signing out the registering session removes its subscriptions.

GET /api/v1/monitor/reconciliation?id=ORDER_ID compares the selected report with existing single trades using ticker, side, filled quantity and net amount including fees. Matches are candidates for review. Broker identity, multi-fill aggregation and statement authenticity require additional evidence. The check never creates a trade or changes an account balance.
