# FIOS model and algorithm evaluation protocol

**Mission:** TD-P05 · **Status:** Proposed research protocol; no candidate has passed it.
**Scope:** Public Kenyan-market research and probabilistic decision-support candidates.
**Owner:** TD Innovation Laboratory, with an independent reviewer and named release authority for any promotion.

This protocol turns the model-improvement requirements in the [FIOS Master Blueprint](MASTER_BLUEPRINT.md#model-and-algorithm-improvement-loop) into a repeatable experiment. It does not authorize data collection, model training, provider calls, trading, deployment, or release. A candidate is “stronger” only for a named task, market universe, horizon, evidence window, and operating budget; there is no universal best model.

For a Kenyan-market pilot, start from the blank [pilot preregistration template](KENYAN_PILOT_PREREGISTRATION_TEMPLATE.md); registration does not authorize execution or promotion.

## 1. Separate the questions being evaluated

Register each candidate against one primary question before accessing holdout outcomes:

1. **Evidence extraction:** Did it identify and cite the relevant dated fact without changing its meaning?
2. **Forecast quality:** Did a probability or interval forecast score better than the declared baseline on eligible future observations?
3. **Risk explanation:** Did it identify the relevant portfolio or market exposure without omitting material uncertainty?
4. **Decision usefulness:** Did it improve a user-defined decision process after realistic frictions, without implying guaranteed returns?

These are different claims. Better summarization does not establish forecasting skill; better forecasts do not establish implementable profitability; simulated utility does not establish a trader outcome. The product must label which question was tested and must not promote a candidate on a different one.

## 2. Candidate and experiment record

Before a run, write an immutable experiment record with:

- experiment ID, owner, independent reviewer, creation time, code/configuration revision and candidate identifier/version;
- orchestration version, role assignments, prompt/template hashes, provider/model deployment identifier, inference parameters, dependency/runtime versions, and random seed where supported;
- task, target definition, forecast horizon, eligible issuers/universe and exclusions;
- source and dataset snapshot IDs, observation time, first-publication/availability time, revision history, rights evidence and permitted operations;
- input feature definitions and the exact as-of cutoff used for every prediction;
- simple and current-production baselines, scoring metric, minimum effect of interest, uncertainty method and decision rule;
- chronological training, tuning, validation, frozen-test and shadow windows, including an embargo where labels overlap;
- all candidate/model/feature/threshold trials already attempted on the same research question;
- expected compute, provider calls, concurrency, latency and cost ceilings, timeout and deterministic fallback;
- predeclared exclusions, missing-data policy, corporate-action treatment, execution/friction assumptions if decision utility is assessed, and stopping/rollback conditions.

An incomplete record blocks the run. Freeze the evaluation plan and holdout access before the first score. A change to the target, universe, horizon, features, metric or decision rule creates a new experiment and cannot reuse a repeatedly inspected holdout as if it were untouched.

## 3. Kenyan-market data admissibility and point-in-time controls

The data steward verifies that a source permits each intended operation independently: collection, retention/cache, feature generation, internal research, historical replay, model inference, training/fine-tuning and publication of derived outputs. A general API subscription or permission to display data does not establish permission for model training or redistribution. Record the governing terms, date checked, affected fields, geographic/product scope, expiry and reviewer. If a necessary right is unclear, exclude the source and mark the resulting coverage gap.

Every observation must retain source identity, event/observation time, first-known availability time, retrieval time, revision/correction time and adjustment status. A replay may use only what was available at its simulated decision time. Never backfill later filings, corrected prices, future corporate-action details, or revised macroeconomic releases into an earlier information set. Retain immutable input/output artifacts only where data/provider terms allow it and privacy policy permits it. Retain hashes, references or reduced audit metadata only when those items are themselves permitted to be retained and privacy-safe. Mark a run an **exact rerun** only when the permitted original inputs and execution artifacts remain accessible and the relevant execution is reproducible; otherwise call it an **audit replay**. Hosted-model output may vary even with the same prompt and nominal model name.

For NSE research, the dataset manifest explicitly records the trading calendar and session boundaries, counter/issuer identity changes, suspensions and non-trading intervals, stale and zero-volume observations, corporate actions and dividends, quote/price adjustment rules, liquidity/coverage strata, and applicable currency and fee assumptions. Distinguish an unavailable observation from a zero return. Exclude or separately report periods where a counter could not realistically be entered or exited. State the issuers and periods not represented; do not generalize a narrow liquid-counter sample to the entire exchange.

## 4. Baselines and scoring

Each experiment includes at least:

- a **naive baseline** appropriate to the target (for example, no-change/random-walk for a price-level target or a historical/base-rate probability for an event);
- the **current validated method**, if one exists for exactly the same task and evidence cutoff;
- the proposed candidate and any deterministic rules needed for the workflow.

Use a proper scoring rule for probabilistic forecasts (such as Brier or log score for an event, or pinball loss for quantiles), and report calibration alongside discrimination/error. Fix the primary metric and direction before evaluation. Report confidence intervals or another justified uncertainty analysis, sample size, eligible/abstained fraction, coverage, missingness and results by time period, issuer/liquidity stratum and relevant market condition where sample size permits. Show the absolute score and the paired difference from each baseline; a rank order alone is insufficient.

Evaluate evidence grounding separately from forecast accuracy and citation syntax. A valid source ID proves only that the reference exists, not that it supports the attached claim. In a rights-cleared challenge set, have qualified reviewers adjudicate each material claim against an exact source span/field and as-of time, with disagreements resolved under a documented rubric. Report unsupported material factual claims divided by all adjudicated material factual claims; report cited-claim support rate as claims with citations that are adequately supported divided by all claims with citations; citation coverage as claims with at least one adequate citation divided by all material claims; and missed material evidence as required evidence items omitted divided by all adjudicated required evidence items. Report correct abstention on conflicting or insufficient evidence as correctly abstained cases divided by all adjudicated conflict/insufficiency cases, and unnecessary abstention as abstentions on answerable cases divided by all adjudicated answerable cases. Include adversarial text, revisions, contradictions and numeric/date claims. Deterministic calculations and exact issuer values should be checked against their canonical inputs; an LLM judge alone is not a ground-truth oracle. Register task-specific acceptance thresholds and minimum sample sizes before evaluating; these definitions do not imply universal acceptable rates.

If the claim concerns decisions, state a separate user-relevant utility measure and the price source, assumed decision/execution delay, order size and capacity, fees, spreads, market-impact and slippage model, fill/partial-fill rules, liquidity limits, market closures and currency conversion. Show sensitivity to those assumptions and the available order-book or trade/quote evidence supporting them. When capacity, executable pricing or market-impact evidence is unavailable, withhold an executable-return or trading-utility claim; report only the forecast metric or a clearly labeled limited scenario. Do not equate forecast accuracy, model consensus, a risk-adjusted historical return, or user engagement with future profits or causal user benefit.

## 5. Time-respecting evaluation and selection-bias control

Split by time, never by randomly shuffling observations across future and past. Use rolling or expanding walk-forward evaluation with a fixed forecast origin and point-in-time features. Purge training examples whose outcome windows overlap a validation/test boundary; add an embargo suited to the target horizon and data publication delay. Keep a final chronological holdout sealed until model, feature, threshold and role choices are frozen. A shadow period must use only eligible observations and must not feed its outcomes back into tuning while it is being scored.

Log every attempted model, feature set, prompt, threshold and role combination, including failed and abandoned trials. Apply a multiple-testing/data-snooping adjustment appropriate to the search and sample, and report selection-bias diagnostics when assumptions and sample size support them. The Probability of Backtest Overfitting and Deflated Sharpe Ratio literature describes why repeated search and selection can inflate apparent performance; neither statistic repairs leakage, rights violations, poor labels or non-representative NSE coverage ([PBO paper](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2326253), [Deflated Sharpe Ratio](https://doi.org/10.2139/ssrn.2460551), [White’s Reality Check application to technical rules](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=65140)).

Preserve failed, inconclusive and negative trials. Do not select only the best issuer, time slice, regime, prompt or threshold after observing results. If the holdout was inspected during iteration, retire it for confirmatory claims and register a new future evaluation window.

## 6. Specialist subteam and model-role evaluation

The router chooses a task-specific team; not every request calls every role. For public market research, the candidate roster can include:

| Role | Required output | Independent failure check |
| --- | --- | --- |
| Data and provenance steward | Eligible evidence IDs, as-of times, rights, freshness and coverage | Reject future, stale, unlicensed, duplicated or unreconciled inputs |
| NSE issuer/disclosure analyst | Dated issuer facts and filing/disclosure conflicts | Require primary-source evidence and preserve conflicting records |
| Kenyan market and macro analyst | Session, liquidity, sector and CBK/KNBS/Treasury context | Separate observed association from causal explanation |
| Quantitative analyst | Registered target, method, baseline and uncertainty | Check leakage, selection bias, unstable denominators and regime fragility |
| Risk analyst | Named exposure/scenario with input limits | Keep account-derived context out of public roles; expose missing prices and assumptions |
| Adversarial reviewer | Strongest alternative explanation and evidence that would falsify the claim | Work from the same frozen evidence but form a separate conclusion |
| Evidence synthesizer | Cited findings, disagreement, uncertainty and next evidence to monitor | Cannot convert agreement, confidence wording or majority vote into certainty |

For every added role, run an ablation against the same examples and baselines: full team, team without that role, single best role/model, and deterministic-only workflow. Randomize or blind reviewer presentation where practical. Measure incremental evidence quality, forecast score or task-specific decision quality, abstention/error behavior, cost and tail latency. Retain the role only if its predeclared contribution replicates on later chronological windows and outweighs its operational cost. Correlated models are not independent confirmations; agreement should be weighted by verified error dependence, not model count.

The portfolio-risk role may receive account context only inside an explicitly authorized, least-privilege boundary with verified provider controls. The data steward must block public research roles from receiving account identifiers, holdings or private labels. A user correction or trade outcome is not automatically a label; use it only under a declared purpose, consent and retention/deletion policy.

## 7. Promotion gates and autonomy

Every gate is scoped to the registered task and release authority. No candidate can approve itself, rewrite financial definitions, grant data rights, expand account access, create trading authority or change an unregistered methodology.

1. **Discovery:** metadata-only watch of allowlisted candidates and publications; no download, install, execution or inference call.
2. **Eligibility:** provenance/signature, license, dependency/security, data rights, privacy boundary and resource budget reviewed; otherwise reject or defer.
3. **Offline replay:** preregistered point-in-time evaluation against baselines; preserve the full search ledger and negative results.
4. **Independent challenge:** reviewer checks evidence, code/config, leakage, data rights, multiple testing, calibration and claims.
5. **Shadow:** isolated, non-user-visible, non-executing candidate; immutable inputs and separate score ledger; no live threshold/weight updates.
6. **Canary:** only within a named authority’s previously approved distribution scope and measurable policy; human-visible uncertainty, deterministic fallback, monitoring and automatic rollback are required.
7. **Broader promotion:** only when the preregistered gates pass on future chronological windows and the authorized policy permits this exact task, data, method and distribution. Scope or methodology changes return to explicit review.

Promotion thresholds must be set from a baseline and a justified minimum effect before the candidate is scored. They include non-inferiority on safety-critical measures, demonstrable incremental value, calibration/coverage stability, acceptable abstention and missing-data behavior, cost/latency ceilings, verified rights/privacy, and a tested rollback path. If evidence is insufficient, keep the current validated version or deterministic evidence-only result and state that no stronger candidate has been established.

After promotion, monitor by task, horizon, issuer/coverage and time window. A material regression, provenance break, rights expiry, unexpected cost, degraded calibration, excessive abstention change, provider failure or unexplained distribution shift pauses the candidate and restores the last known-good version. Record the candidate, policy, evidence snapshot, release authority, deployment window, metrics, dissent, rollback condition and eventual disposition.

## 8. Required report and current state

Every completed experiment report contains the registered plan, candidate and baselines, eligible data/rights manifest, exact as-of policy, code/configuration/runtime, prompt/template and provider/model versions, all trials, time splits, primary and secondary scores, uncertainty, calibration, abstentions, coverage, subgroup/period results, costs/latency, reviewer findings, limitations, whether the run is an exact rerun or audit replay, disposition and next evidence required.

**Current state:** This document is a proposed protocol only. No candidate discovery job, rights-verified evaluation dataset, model comparison, market-prediction result, shadow run, canary, promotion or rollback implementation is established by its existence. The checked [`team.mjs`](../../../../central-intelligence/team.mjs) validates output shape and that cited IDs occur in the supplied evidence; it does not establish semantic claim-to-source support. The checked `central-intelligence/wrangler.toml` sets `CENTRAL_AI_ENABLED` to `0`; deployed overrides and live behavior were not verified. No claim-level grounding benchmark was verified. The current source/configuration claims remain in the [capability map](../TD-P02/FIOS_CAPABILITY_MAP.md) and [product vision](../../../PRODUCT_VISION.md#collective-and-adaptive-fios-intelligence); release evidence remains pending in the [master blueprint](MASTER_BLUEPRINT.md#fios-release-assessment).
