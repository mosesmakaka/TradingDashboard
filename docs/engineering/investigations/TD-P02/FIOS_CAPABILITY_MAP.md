# FIOS Capability Map — P02 Baseline

This map compares the long-term direction in `docs/PRODUCT_VISION.md` with source evidence. Maturity is not a production-readiness rating. The fuller per-feature evidence and caveats are in [Feature Reality Matrix](FEATURE_REALITY_MATRIX.md).

| Strategic capability | Current foundation found | P02 maturity | Gap / qualification |
|---|---|---:|---|
| Understand a personal portfolio | Web and native portfolio views, account-scoped trades/cash, average-cost calculations and saved quote snapshots | M5–M6 bounded implementation | New account initialization is empty; owner checkout is fixture-backed. Current live quote state and physical-device acceptance are unverified. |
| Understand portfolio risk | Concentration, scenario, stress, allocation and modeled exit/order-book tools in web research and selected native views | M4–M6 by feature | Stress/scenario parameters are assumptions; no broker execution. Cross-platform output parity and quantitative validation remain open. |
| Understand recorded performance | Event-based performance ledger with checkpoints, cash flows, fees, dividends, splits and statement reconciliation; separate personal on-device ledger | M4–M5 | Financial convention and edge-case audit remains incomplete; no complete differential parity verification. |
| Investigate market evidence | Central Intelligence Worker/API, source-indexed news and issuer information, dated citations, research shell and issuer document desk | M4–M6 source-level | Data is collected from configured providers when enabled; deployed freshness, coverage and redistribution rights are not currently verified. Document desk seed content is synthetic and labeled sample. |
| Preserve records and reconcile statements | M-Pesa CSV preview/import/reconciliation with explicit consent and duplicate handling; order-report import/reconciliation without placement | M4–M5 | Real statement/provider behavior and broader broker-format coverage are unverified. Orders are not placed by the app. |
| Understand one’s behavior and decision quality | Research/catalog language describes behavioral opportunities; saved trades and personal activity can support future analysis | M0–M2 | No verified user-facing behavioral profiling, decision journal analytics, bias detection or validated behavioral model found in sampled source. |
| Ask grounded portfolio questions | Gated main Worker assistant assembles dated portfolio evidence and calls Workers AI; deterministic local assistance exists | M3–M4 source-level | Live gate, privacy expectations, inference quality, cost boundary and answer accuracy are unverified. No inference was invoked. |
| Ask public market research questions | Central Intelligence answer route and citation validation; deterministic fallback and optional model-team path | M4–M5 source-level | Team model is disabled in checked config; live research data availability and answer quality remain unverified. |
| Use an integrated native Apple experience | SwiftUI app, WidgetKit extension, passkey flow, native market/research/records screens, Keychain/session storage and shared JS calculation adapter | M4–M6 by component | Current target build, screen-reader/assistive-tech acceptance and alert subsystem integration are incomplete. Some upload views are disconnected. |
| Use the system offline | PWA generic offline shell and a separate on-device personal ledger in native source | M3–M4 | Private connected portfolio data is intentionally unavailable offline. Real offline/restore behavior not re-exercised in P02. |
| Institutional or multi-domain operating system | Shared research, account, calculation and source-provenance foundations | M0–M1 | No established multi-tenant organization, permissions/workflow engine, institution-scale risk aggregation, governance plane or broad FIOS orchestration was found in the inspected code. |

## Strategic assessment

The repository is a substantial NSE portfolio and public-research product with selected risk, records, native and AI foundations. The FIOS identity is a direction, not a description of a currently complete operating system. The highest-value foundations to preserve are dated source provenance, account/public data separation, shared dashboard calculations across web and iOS, explicit sample-state labeling, and no-order-execution boundaries. P03 should map the supported architecture and interfaces before any consolidation or broad capability expansion.

## Evidence limits

This map is based on the source paths and project documentation sampled in P02. The 314 tracked paths have not all been reviewed individually. Production deployment, live market access, customer acceptance, institutional workflows and behavioral-model validity were not examined.
