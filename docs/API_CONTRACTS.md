# Native API contracts

AccountConnection expects a successful JSON response from the requested host and supplies a matching Origin on JSON POST requests. An authenticated 401 or redirect to login resets local session state. Verify these paths with a dedicated account before distribution.

| Interface | Native consumer and data requirements |
| --- | --- |
| GET /data/portfolio.json and /data/prices.json | AccountConnection reload combines both responses through Dashboard.load. Portfolio trades and dated quote snapshots feed valuation. |
| POST /api/refresh | Requests a provider refresh. A successful call alone does not establish quote freshness. |
| GET and POST /api/v1/ledger/entries | PerformanceJournal reads and appends account entries. Stable entry IDs support retries. |
| GET /api/v1/ledger/performance | Records supplies inclusive from and to Nairobi dates. Render missing-price and opening-statement issues alongside the result. |
| GET /api/v1/research and POST /api/v1/research/{id} | ResearchLab reads published tool definitions and submits their inputs. |
| /api/v1/monitor | TradingMonitor uses account rules, alert history and broker revisions. |
| POST /api/mpesa/preview, /import, /reconcile and /delete under /api/mpesa | Records previews the input, obtains consent and submits decisions. Deletion is explicit. |
| POST /api/insights | Records submits a question. Provider failure needs a visible unavailable state. |

Additional schemas and limits are in [historical accounting](performance-ledger.md), [research](trader-research-api.md) and [order monitoring](order-monitor.md). The checkout contains fallback-host logic. Mirror deployment, authorization boundaries and session behavior need verification before relying on it.

The on-device assistant reuses authenticated GET /api/v1/ledger/entries, GET /api/v1/monitor and GET /api/v1/ledger/performance?from=YYYY-MM-DD&to=YYYY-MM-DD. The model can select a read operation, a ticker, a date range and a local filter. Host and paths are controlled by the app. Only the two dates are sent for a performance query. Search terms and question text remain on device in this mode.

The Alpha research catalog adds an optional source capability registry. Authenticated `radar` and `screener` requests use the existing research origin and body limits. The bundled iPhone path works offline on the selected portfolio’s saved data. See [Alpha endpoints](trader-research-api.md#alpha-endpoints).
