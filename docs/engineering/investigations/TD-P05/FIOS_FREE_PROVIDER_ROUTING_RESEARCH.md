# FIOS free-inference provider routing research

**Checked:** 2026-12-08 · **Mission:** TD-P05 · **Status:** Research and proposed routing policy only.
**Scope:** Public-market research inference; this is not account approval, provider onboarding, deployment or a claim that current free quotas meet production demand.

The target architecture is one FIOS experience over multiple independently operated model services. That does not mean sending every request to every service. Route the minimum task-specific team concurrently only when the providers are eligible for the input, have usable quota, and have demonstrated complementary value. Deterministic source validation, market math, ownership and fallback stay under FIOS control; model providers return bounded analyses over immutable evidence references.

## Verified public provider terms and constraints

The following pages were checked on 2026-12-08. Quotas, model availability, pricing, privacy terms and account eligibility can change. Values below are public documentation, not confirmation of this project's subscriptions, deployed resource, secret configuration, or current account quota.

| Provider | Publicly documented free/usage behavior | Data/privacy constraint | FIOS disposition |
| --- | --- | --- | --- |
| Cloudflare Workers AI | Public pricing lists 10,000 Neurons/day on Workers Free; excess requires Workers Paid and fails on Free. Some models require a paid billing method. | Existing FIOS binding is checked in source, but `CENTRAL_AI_ENABLED` is `0`; account-specific usage/cost and data settings are not verified. | Keep disabled until the authorized account plan, eligible model IDs, limits and zero-billing behavior are confirmed. Never auto-switch to a model marked paid. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| Google Gemini Developer API | Public pricing page lists a free tier for selected models and says free-tier prompts/responses may be used to improve Google products; rate limits and model availability vary. | Treat all free-tier inputs/outputs as provider-visible and potentially used for product improvement. Do not send account-derived or user-private context through this tier. | Consider only for authorized public evidence after source rights, model-specific terms and quota are checked. Do not mistake zero token price for an appropriate privacy posture. [Pricing and data-use table](https://ai.google.dev/gemini-api/docs/pricing) |
| GroqCloud | Limits are per organization and model, with the exact current limits shown in the account. The published table is a high-level summary; free and developer limits differ. | Groq says inference inputs/outputs are not retained by default, but may be temporarily logged up to 30 days for reliability or abuse monitoring unless Zero Data Retention is enabled. Account settings are not inspected. | Candidate for public-data specialist work only after the actual organization limits, model, retention controls, terms and data location are verified. No private account payloads by default. [Rate limits](https://console.groq.com/docs/rate-limits) · [Data handling](https://console.groq.com/docs/your-data) |
| OpenRouter | Its public free-model collection says `:free` variants have a 20 RPM / 50 RPD cap; failed attempts count. Other $0 models can require a funded account and still have provider-specific limits. | OpenRouter forwards inputs to the selected or automatically routed model provider; provider retention/training practices differ and must be checked for the exact routed model/provider. | Use only with a pinned, policy-eligible provider/model route; disable automatic provider routing when eligibility cannot be guaranteed. Never send account data through an unreviewed route. [Free model limits](https://openrouter.ai/collections/free-models) · [Privacy and model-provider data practices](https://openrouter.ai/privacy) |
| Microsoft Foundry / Azure | Foundry quota is scoped by subscription and model and can be per region. Public quota documentation shows some Free Tier model deployments at zero requests/tokens. | The founder has made Azure for Students available for necessary work with conservative use. The current subscription, credit balance, quota, region and model eligibility are not inspected. A student subscription is a limited credit pool, not perpetual free capacity. | Candidate only after verifying the exact offer, region, model quota, remaining credits, expiry and enforceable budget/usage guards. Prefer verified no-charge quota; use student credits only within the founder's existing authorization and a bounded estimate, with no postpaid usage or paid fallback. This research did not create resources, deploy or consume credits. [Quotas and limits](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/quotas-limits) |

## Proposed adapter and router contract

Represent each approved provider/model combination in a server-side registry with:

- stable provider and model identifiers, pinned API/adapter version, region and endpoint class;
- task roles allowed, structured output contract, context/token bounds and tested language/domain coverage;
- current free/paid status, account quota evidence and check date, per-task request ceiling, daily ceiling, timeouts and retry/backoff policy;
- public/private data classes permitted, prompt/response retention, training use, abuse logging, deletion controls, data location, subprocessors, terms/license evidence and review expiry;
- task-specific evaluation results and uncertainty/abstention, failure rate, p95 latency, provider availability, calls used and cost (including a hard zero-spend rule where required);
- deterministic fallback and removal/disable switch.

Unknown, stale, expired or unverified registry fields mean **ineligible**. Do not infer free access from a model name or from another person's account. Keep keys server-side, never use a client's provider preference as authorization, and prevent any provider failure or routing fallback from selecting a paid model implicitly.

The router classifies task and data first, then filters eligible models/providers by rights, privacy, verified capacity, and compatibility. It selects only the specialists needed for the question. If independent challenge is required, send distinct, role-specific prompts concurrently to eligible providers; record provider/model versions and per-role findings separately. Model agreement is not independent confirmation if evidence sources, model families, or failure modes are shared. Use the ablation and time-aware evaluation in the [FIOS model evaluation protocol](FIOS_MODEL_EVALUATION_PROTOCOL.md) to prove each provider/role adds value before keeping it.

Concurrency must be bounded by an explicit per-task deadline and provider quota reservation. Use one attempt per eligible role by default; retry only when the provider's `Retry-After` or equivalent policy allows it and the retry fits the remaining task budget. Do not retry every specialist against every provider after a quota or timeout failure. An optional role can fail without blocking the primary evidence path; a required role failure, rights failure, source conflict or unresolved material disagreement yields a visibly partial/degraded result or abstention. Deterministic calculations and source-linked evidence remain available without inference.

## Data boundary and free-tier rule

The first multi-provider pilot is public-research-only. Public data still requires source rights for the particular inference, replay and output use; “publicly accessible” is not equivalent to unrestricted model processing or redistribution. Do not transmit personal information, holdings, transaction history, user labels, private documents, credentials, or account-derived summaries to any free-tier provider. For account-aware analysis, require a separately reviewed provider and data-processing boundary, explicit purpose and user authorization, minimum-necessary fields, verified retention/training/access/deletion controls, and a revocable consent record. If any control is unknown, process locally/deterministically or abstain.

## Rollout sequence

1. Keep the existing AI flag disabled; record current code/configuration and provider account state without reading or exposing secrets.
2. Select one task and public-only synthetic/authorized fixture set; record its baseline and permitted source operations.
3. Add a registry and provider adapters behind disabled configuration, with allowlist validation, bounded budgets, per-provider circuit breakers, observability and deterministic fallback.
4. Evaluate one provider and one concurrent independent reviewer against single-model and deterministic baselines using the [evaluation protocol](FIOS_MODEL_EVALUATION_PROTOCOL.md). Measure lift, disagreement quality, quota exhaustion, latency, abstention and provider costs/credits.
5. Add another provider only if it is independently eligible and the incremental value replicates. Keep a provider only while it stays within verified limits and quality gates.
6. Shadow only after rights/security review; canary and promotion remain subject to the release-authority policy in the [Master Blueprint](MASTER_BLUEPRINT.md#model-and-algorithm-improvement-loop).

This proposal did not configure Azure, create resources, consume student credits or set up external provider secrets. Before enabling a pilot, recheck account-specific terms, quotas, remaining credits and spend controls; keep any Azure use within the founder's existing conservative authorization and do not allow postpaid charges or a paid fallback.

## Review references

- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [Google Gemini Developer API pricing and free-tier data-use terms](https://ai.google.dev/gemini-api/docs/pricing)
- [GroqCloud rate limits](https://console.groq.com/docs/rate-limits) and [data retention](https://console.groq.com/docs/your-data)
- [OpenRouter free-model limits](https://openrouter.ai/collections/free-models) and [provider data practices](https://openrouter.ai/privacy)
- [Microsoft Foundry quotas and limits](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/quotas-limits)

**Current state:** No new provider was configured or called. This document does not verify the founder's provider accounts, current balance/quotas, source rights, live quality, latency, or zero billing. It does not itself deploy or configure a provider. The founder's existing bounded authorization for necessary Azure Student use remains in effect only with verified current credits/quota and spend guards; do not incur postpaid usage or allow paid fallback.
