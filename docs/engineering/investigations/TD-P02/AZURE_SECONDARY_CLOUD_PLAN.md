# Unified Multi-Provider Platform Plan

**Status:** Proposed follow-on work, not an implementation or subscription audit. Prepared 2026-12-03 from the founder's Azure note, the supplied architecture sketch, and the checked TradingDashboard source baseline `dc58a8582c053c630cd1f79a3b29b7f8d640e71c`.

## Product direction: one platform, multiple concurrent providers

TradingDashboard should behave as one product even when several independent cloud providers are active at once. The browser and iPhone call TradingDashboard's stable API; they do not choose a vendor, keep vendor credentials, or need to know where a task ran. A small coordinator routes each bounded workload to the provider best suited to it, and can dispatch independent work concurrently where parallel execution improves latency or coverage.

Cloudflare remains the app-facing gateway and the source of truth for authentication, authorization, account state, primary records and job status. Other providers are execution and data-source adapters, not separate products. Keep the existing Cloudflare paths usable when any secondary provider is unavailable, over quota, disabled or changed. Azure can participate concurrently, but its student subscription must not become a production-critical dependency.

Run services concurrently by assigning bounded responsibilities, not by sending every request to every vendor. Parallelize independent read-only research or computation only when results can be reconciled, deduplicated and attributed. For mutations, financial ledger writes and account ownership, retain one canonical Cloudflare-mediated write path. Provider timeouts, retries, quotas and circuit breakers must prevent a slow or exhausted provider from holding up unrelated work. If the task is not improved by concurrency, route to one provider and keep the user experience unified.

The provider catalog should be discovered and maintained by workload, not by marketing labels such as “free.” Candidate rows include market/research data, bounded compute, document extraction, model inference, static delivery, and encrypted backup. For each candidate, record region, current free quota, account eligibility, terms and data rights, cold-start/latency, storage/network/logging charges, secrets, data classification and an automatic-off condition. The previously selected public-research pilot is the first place to evaluate more free providers in parallel: use public/licensed inputs, compare provenance and freshness, cap calls, and publish one normalized result with source attribution. Do not mix provider output into private portfolio records without an explicit user flow.

## Subscription constraint

Microsoft's current Azure for Students offer describes USD $100 of credit for 12 months, one eligible subscription per customer, and subscription disablement when credit is exhausted or expires. The offer states that Azure services are for education, teaching, noncommercial research, or software design, development, testing and demonstration for those purposes. Treat this account as a personal learning and prototype environment. Do not put commercial production traffic, investor/customer data or a production dependency on it unless Microsoft confirms eligibility under the applicable terms and the founder supplies an appropriate commercial subscription.

Credits are time-limited, not a cash balance that can be carried forward. The attached proposal's $60 “reserve” can only mean a target to leave unused during this offer period; it is not a guaranteed reserve after expiration. Microsoft's subscription spending limit disables resources when included credit is exhausted, while its Cost Management budgets and alerts are notifications, not a configurable $2/month hard cap. Treat the $2 monthly target and $5 alert threshold as internal goals, then enforce per-feature request, concurrency, storage and run-time quotas in TradingDashboard itself.

Current service pages advertise Azure Functions Consumption grants and Azure Container Apps free allowances, and Document Intelligence has a 500-pages/month free option. Their scope and eligibility differ: the Functions pricing page says its Consumption free grant applies to pay-as-you-go pricing and that storage is billed separately. Do not model these allowances as available to the Student offer until the exact subscription, region, plan and resource are checked in the portal and pricing calculator.

Sources checked 2026-12-03:

- [Azure for Students offer and terms](https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p/)
- [Azure for Students overview](https://learn.microsoft.com/azure/education-hub/about-azure-for-students)
- [Student subscription disablement and expiry](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/azurestudents-subscription-disabled)
- [Azure spending limit behavior](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/spending-limit)
- [Azure Functions pricing and free grant scope](https://azure.microsoft.com/en-us/pricing/details/functions/)
- [Azure Container Apps pricing](https://azure.microsoft.com/en-us/pricing/details/container-apps/)
- [Document Intelligence pricing](https://azure.microsoft.com/en-us/pricing/details/document-intelligence/)

All quotas, product names, eligibility, regions and plan rates can change. They must be rechecked before choosing an implementation. The subscription's actual offer, balance, expiry, region and limits have not been inspected.

## Public-research data-rights gate (rechecked 2026-12-07)

“Free” is not an eligibility or redistribution guarantee for the selected public-research pilot. Mansa API's [current terms](https://mansaapi.com/terms) and [licensing page](https://mansaapi.com/licensing) allow free-tier display only with visible attribution and up to 24 hours of cache, but exclude use by or for financial/investment firms and investor-facing financial data/research/analytics products. The licensing page says those products require at least its Platform / AI licence. Its terms also prohibit spreading one organisation's use across keys to remain on a lower tier. Therefore, do not treat a Mansa Free key as cleared for FIOS, and do not use separate Worker caches or keys to work around provider quota/licence limits. Obtain written Mansa classification or select a source with terms that clearly permit the intended product.

The configured RapidAPI NSE listing advertises financial dashboard and portfolio use cases, but its [marketplace terms](https://rapidapi.com/page/terms) put API-specific rights between the listing provider and consumer and assign the provider responsibility for its listed terms and related claims. The Nairobi Securities Exchange's [licensed-vendors page](https://www.nse.co.ke/dataservices/nse-licensed-information-vendors/) says a distribution licence is required for any entity passing NSE data to clients, including via applications or websites; its [delayed-data page](https://www.nse.co.ke/dataservices/delayed-data/) also requires licensing for derivative products and redistribution. The RapidAPI listing and Basic quota do not establish this permission or confirm the listing/provider's chain of rights. Stage 2 may run data sources concurrently only after each source's product use, attribution, freshness, caching and downstream rights are verified in writing for FIOS; otherwise select sources with explicit reuse permission or limit the experiment to non-external synthetic/public inputs whose terms allow the intended use. No provider entitlement or live request was checked.

## Staged roadmap

| Stage | Work | Default data and operating rule | Gate |
|---|---|---|---|
| 0. Provider and entitlement inventory | Read-only check actual accounts, terms, regions, quota/credit balance, expiry and cost visibility for Cloudflare, Azure and any public-research providers. Verify data rights and fully loaded costs including storage, logs and network. | No new resource, deployment, payment change or private-data transfer. | Keep only providers/workloads with eligible terms, known data provenance and bounded cost. |
| 1. Unified coordinator contract | Define a compact registry of workload capabilities plus versioned job/result schemas, user ownership, idempotency, deadlines, cancellation, provider health, per-user/provider quotas and provenance. Keep identity, canonical state and job status at Cloudflare. | Synthetic/public fixtures; no Azure portfolio data. Add only adapters for concrete workloads, not a generic cloud platform. | Provider can be disabled or replaced without changing app clients or losing canonical state. |
| 2. Concurrent public-research pilot | Run at least two eligible public-data/research sources concurrently for independent collection or comparison. Normalize timestamps, symbols, units and licensing/source attribution; deduplicate; surface disagreements and stale sources rather than silently averaging. | Public/licensed inputs only; per-provider rate and spend limits; avoid duplicate paid calls. | Record accuracy, source availability, cost, latency and quota behavior; preserve a usable result when one source is down. |
| 3. Bounded compute adapters | Compare Workers/local and an Azure Functions or scale-to-zero Container Apps prototype for a compute-heavy Monte Carlo/stress/backtest job. Independent jobs may execute in parallel under a shared queue quota. | Synthetic portfolios or public fixtures; bounded CPU, memory, runtime, replicas and output. Financial ledger writes remain canonical at Cloudflare. | A measured benefit, verified Student eligibility and reproducible outputs against an independent baseline. |
| 4. Resilience and operations | Add per-provider health, timeout, circuit breaker, bounded retry with jitter, queue age, result freshness, graceful degradation, kill switch and cost/quota telemetry. | Fail closed for financial mutations; serve last-known clearly dated public research where safe; never hide a provider outage. | Demonstrate one provider outage/quota exhaustion without blocking sign-in, portfolio display or other provider work. |
| 5. Sensitive-data capabilities | Consider document extraction, private AI or backup only after consent, encryption, deletion, key ownership, retention and eligible subscription terms are reviewed. Keep a human confirmation before ledger writes. | No customer bank statements, private investor documents or production backup on the Student offer. | Separate privacy/security and commercial eligibility review; validate extraction, restore or model output with bounded costs before a product decision. |

## Proposed request path

```text
iPhone / browser
      │ authenticated request
      ▼
Cloudflare API ─── primary account state / authorization / job status
      │ bounded, signed, idempotent async job
      ▼
Provider coordinator ─── concurrent bounded workload dispatch
      ├── Cloudflare Workers ─── app APIs, canonical records, scheduled edge tasks
      ├── Azure Student prototype ─── eligible bounded research compute
      └── other verified free adapters ─── public research/data tasks
      │ normalized, attributed, versioned results; no provider writes account state
      ▼
Cloudflare validates, deduplicates and stores canonical job/result ─── one app response
```

Implement the coordinator as a small workload registry and provider adapters around concrete use cases. A shared response includes source/provider, data timestamp, freshness, method/version, status and any disagreement. Do not build a broad abstraction for hypothetical services. Failures, timeouts, disabled flags, quota exhaustion and Azure expiry leave work retryable or visibly unavailable without affecting sign-in, portfolio display, import or primary records.

## Cost and security guardrails

- No always-on VMs, Kubernetes, dedicated AI endpoints, paid marketplace products, automatic subscription upgrade or unconstrained autoscaling. Prefer scale-to-zero, scheduled-on-demand and existing included capacity, after verifying actual eligibility.
- Treat a free allowance as a provider-specific ceiling, not a cost guarantee. Enforce application-level monthly and per-user quotas, per-provider concurrency, execution time, payload size, storage size, retention and kill switch. Azure budgets are alerts, not hard caps.
- Run providers concurrently only within explicit global and provider-specific budgets. Add backpressure and fair scheduling so one provider cannot starve the others; make duplicate work idempotent and avoid fan-out when a single source is sufficient.
- Preserve source attribution, freshness and licensing for all external data. Free access does not imply redistribution rights, stable availability or permission to train models.
- Keep Azure secrets in a managed secret store, out of Git and out of client builds. Prefer a least-privilege service identity and short-lived signed job messages. Do not grant the worker direct write access to the primary account database.
- Use Bicep only for a resource that passed stage 0; pin regions, plan/SKU, maximum replicas, retention, diagnostic volume and deletion behavior. Make teardown straightforward and testable.
- Recheck actual credit and remaining offer time before each experimental phase. Student credit exhaustion or expiry can disable the Azure subscription and any resources/data there.
- Do not infer production use rights from a student subscription, student credits, a free quota or an investor demo. A commercial path needs an eligible commercial offer and separate cost approval.

## P03-A proposal

Create **TD-P03-A — Unified Multi-Provider Runtime and Governance** as a supplementary mission after P02. Start with the provider/account/terms inventory and public-research pilot, then the workload coordinator and concurrent provider adapters. Treat Azure as one bounded adapter for eligible research compute; the Student subscription does not authorize production deployment by itself. Azure-specific account inspection and any resource creation remain separate decisions after the read-only inventory.

The user-supplied SVG is treated as a conceptual diagram: its Cloudflare-primary/Azure-secondary split matches this direction, but its service boxes and allowances are not evidence that any Azure resource exists or is eligible.
