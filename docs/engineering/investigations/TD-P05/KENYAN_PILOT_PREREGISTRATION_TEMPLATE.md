# Kenyan Market Pilot Preregistration Template

Status: reusable blank template; no experiment is registered or approved by this file.

Complete, review and freeze this record before examining any validation or test outcome. Keep one record per task, target and horizon. Amendments must be dated with the reason, approver and whether any outcome data had already been observed. Preserve negative and inconclusive runs.

## 1. Registration and authority

- Experiment ID and version:
- Registration date/time and timezone:
- Owner and independent reviewer:
- Repository commit, code/configuration revision and environment:
- Named release/research authority and approved scope:
- Experiment state: proposed / registered / running / completed / stopped:
- Approval record link:

## 2. Research question and intended use

- User question or operational task:
- Precisely stated hypothesis, including null or comparator:
- Intended output: observation / event classification / forecast / scenario / other:
- Intended user and decision context:
- Explicitly excluded use (for example execution, personalized advice or an unapproved account workflow):
- What result would disconfirm the hypothesis?
- What evidence would justify stopping early?

Do not treat model consensus, narrative quality, retrospective returns or engagement as proof of predictive advantage or user benefit.

## 3. Target, horizon and eligible universe

- Target/outcome and exact computation:
- Forecast or detection horizon, anchored to which NSE session/event time:
- Observation time, event time and outcome-label availability time:
- Eligible instruments/information sources, inclusion and exclusion rules:
- Point-in-time universe source and membership rule:
- Treatment of suspensions, delistings, missing history and newly listed instruments:
- Minimum history/liquidity/coverage rule, with units and reason:
- Market calendar/version, session boundary and holiday/closure handling:
- Timezone and currency (state conversion source and timing if applicable):

## 4. Data provenance and rights

For every dataset or source, enumerate the rights needed for this specific experiment; do not infer one permission from another.

| Source/dataset and version | Owner/provider | Observation and availability timestamps | Coverage/revisions | Collection | Storage/cache | Internal analysis/replay | Derived output publication | Model inference/training | Expiry/review date |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |  |  |  |

- Immutable snapshot/content hash and access-controlled location:
- Field-level lineage and corporate-action adjustment policy:
- Missingness, stale marks, duplicates, survivorship and revision risks:
- Personal/account data included? If yes, document approved purpose, minimum fields, consent and processing boundary; otherwise state `none`:
- External model/provider and exact data classes allowed, or state `none`:
- Rights/privacy reviewer and evidence:
- If any required right is unknown, the experiment must not use that source for that operation.

Registration and its approval authorize none of these data operations by themselves. Before collection, retention, processing, inference or training, obtain the separate source rights, privacy/consent approvals and provider approvals applicable to each operation. If approval evidence is absent or ambiguous, do not perform that operation.

## 5. Leakage controls and split plan

- As-of rule for every input and derived feature:
- How late arrivals, corrections and revised disclosures are handled:
- Feature calculation window and embargo relative to the label horizon:
- Chronological train/validation/test ranges and eligible sample counts:
- Purge/embargo logic for overlapping labels or repeated events:
- Frozen holdout custodian/access rule:
- Walk-forward folds and refit policy:
- Point-in-time corporate actions/dividends and publication delays:
- Leakage audit owner and review evidence:

Do not tune on the final holdout. If it is accessed, record the access and retire or explicitly reclassify it before further selection.

## 6. Candidate set and baselines

- Deterministic/domain baseline:
- Simple statistical baseline:
- Existing/current production baseline, if applicable:
- Candidate algorithm/model IDs and pinned versions:
- Orchestrator, specialist-role prompt/template and synthesis versions:
- Inference parameters (including sampling/decoding settings), API/adapter versions and per-role settings:
- Runtime, operating environment and dependency lock/SBOM or exact dependency versions:
- Random seeds and deterministic/reproducibility settings where supported; document nondeterministic provider behavior where not:
- Candidate discovery cutoff and allowlist:
- Prompt, retrieval, feature and decision-rule versions:
- Hyperparameter/threshold search space and trial budget:
- Multiple-comparison/selection-bias correction:
- Ablation plan: each specialist/provider/feature removed one at a time:
- Independent counterpoint/adversarial review plan:

Candidate discovery does not authorize downloading, installing, executing, calling, training or promotion. Record provenance, licence, dependency/security review, resource bound and data rights before isolated execution.

## 7. Metrics, thresholds and failure cases

- One primary metric, unit, direction and calculation:
- Secondary metrics and why each matters:
- Confidence/uncertainty method and sample-size rationale:
- Calibration and abstention/coverage measures:
- Results to report by time period, instrument/liquidity/coverage group and regime:
- Predeclared minimum practical improvement over each baseline:
- Predeclared non-inferiority and safety thresholds:
- Threshold owner and approval date:
- Missing-input, conflict, stale-data and provider-failure behavior:
- Expected failure cases and adversarial examples:

For evidence-grounding experiments, also record:

- Challenge-set ID/version, source types, time coverage, sampling frame and inclusion/exclusion rules:
- Claim segmentation rules, materiality rubric and exact source span/field/as-of-time annotation format:
- Number and qualifications of independent annotators, blinding procedure and disagreement/adjudication process:
- Rights basis for storing/reviewing the challenge set and any generated responses:
- Exact claim-level metric definitions, denominators, treatment of unanswerable items and minimum sample size:
- Held-out challenge cases and controls preventing prompt/candidate tuning against their labels:

These fields supplement the grounding metrics in the [model evaluation protocol](FIOS_MODEL_EVALUATION_PROTOCOL.md); do not substitute an automated judge for the adjudicated reference labels.

Choose a metric that matches the task. For probabilistic predictions, report calibration and a proper scoring rule. For evidence-grounding work, use the claim-level measures in the [model evaluation protocol](FIOS_MODEL_EVALUATION_PROTOCOL.md). Define denominators and minimum sample sizes before execution.

## 8. Trading-utility claim gate (complete only if applicable)

- Is any return, strategy profitability or executable-utility claim intended? yes / no
- Price/quote source, timestamp, delay and executable side:
- Order size, participation/capacity constraint and liquidity floor:
- Fees, taxes, spread, slippage and market-impact assumptions:
- Fill, partial-fill, cancellation and market-closure rules:
- Currency conversion and cash/dividend treatment:
- Order-book/trade/quote evidence available and rights-cleared:
- Sensitivity range and independent reviewer:

If executable prices, capacity or material frictions lack supporting evidence, do not report executable returns or trading utility. Label any scenario as hypothetical and list its limitations; forecast metrics may be reported separately.

## 9. Resource, provider and privacy budget

- Maximum wall-clock time, compute and storage:
- Maximum calls per task/role/provider and maximum concurrency:
- Per-task and aggregate cost ceiling; who verified current quota/credits:
- Paid fallback allowed? Default: no. Any exception requires explicit authorization:
- Timeout, retry, circuit-breaker and deterministic fallback:
- Data retention/deletion and output redaction:
- Provider/model terms and quota evidence review date:

## 10. Decision and promotion record

- Result: supports / does not support / inconclusive / invalidated:
- Registered primary metric and baseline deltas:
- Uncertainty, subgroup results and negative findings:
- Data/right/lineage audit outcome:
- Independent challenge findings and unresolved dissent:
- Decision: reject / repeat with justified amendment / offline follow-up / shadow proposal:
- Specific evidence still required:
- Named approver and date:
- Rollback target and stop conditions, if any later stage is separately approved:

This registration alone authorizes no deployment, user-visible result, canary, model promotion, change to customer claims, spending or transaction capability. Follow the [FIOS autonomy and release gates](MASTER_BLUEPRINT.md#model-and-algorithm-improvement-loop).
