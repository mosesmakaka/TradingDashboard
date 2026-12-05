# Decision review task pack

Use [the synthetic fixture](decision-review-fixture.json) unchanged for each view. This is a draft evaluation instrument. The issuer names, quotes and portfolio are fictional.

## Administration

Show the same records, links and field values in spreadsheet, timeline and graph presentations. Give each view equivalent search and access to source IDs. Use neutral interface labels and identical task wording. Keep this protocol's answer key hidden until responses are recorded. Show the applicable cutoff and allow a participant to record “unknown” with a reason. Eligibility includes records whose recorded availability is exactly at the cutoff. Here availability means receipt into the synthetic evidence set; it makes no claim about when a member of the public could independently access a source. Ask for share counts only: the fixture does not establish a matching current quote for both holdings or a portfolio value denominator.

For an initial pilot, assign a participant to one presentation for this fixture. A later within-person comparison should use matched scenarios with different values and counterbalance presentation order to avoid giving later views an answer from memory. Record task completion, accuracy, elapsed time and confidence separately. Review scoring disagreements against the fixture, using an assessor blind to presentation where possible.

## Assessor key

| Task | Expected evidence and scoring |
| --- | --- |
| T1 | One point each for KES 120 million with E1, excluding the KES 21 quote because E3 arrived at 13:04 despite a 12:55 observation, and correctly attributing the defer decision to E7. E4 is eligible as prior-session evidence only. |
| T2 | One point each for identifying the contract via E5 and L2, reporting both share counts from E6, and declining to treat E8 or L4 as proof of impact. A relationship alone does not establish a causal or financial effect. Both a material commercial relationship and a relationship too small to affect earnings are consistent with the supplied evidence. |
| T3 | One point for the corrected KES 102 million figure via E2 and one for preserving the KES 120 million historical view via E1. L1 may support the explanation. |

Total available points: eight. Credit equivalent wording and correct citations rather than formatting. Flag serious false inclusions separately: presenting the late quote as available at the cutoff, using the revision as the original decision evidence, or treating the claimed cause as established. Score incomplete answers for what they establish, and keep timeouts separate from completed tasks. Use confidence versus correctness to check whether a presentation creates false confidence. Set decision thresholds and sample size before comparative recruitment.

## Scoring dry run

On 2026-12-05, Copilot read the participant fixture without opening this answer key. Codex scored the returned answers against the existing rubric.

| Task | Score | Observed evidence |
| --- | ---: | --- |
| T1 | 3/3 | Selected E1, excluded the quote arriving at 13:04, and attributed the defer decision to E7. |
| T2 | 3/3 | Linked E5 and L2, reported both E6 share counts, and identified the claimed earnings effect as unestablished. |
| T3 | 2/2 | Used E2 for the current correction and E1 for the original decision view. |
| Total | 8/8 | Zero serious false inclusions. |

The response raised two rubric clarifications. E8 has unknown availability and should be excluded from cutoff claims. Its missing timestamp does not prove it arrived later or that it was unavailable in the world. The historical view may note that a revision exists, provided it labels the revision as later and preserves E1 as the original decision evidence. The score does not depend on one particular visual treatment.

For scorer calibration, use two counterexamples with the same otherwise correct answers. If an answer uses E3 as a current quote at decision time, score T1 at 2/3 and log a serious temporal error separately. If an answer treats L4 as proof of realised earnings impact, score T2 at 2/3 and log a serious causal error. An otherwise correct answer that explicitly says E8's availability is unknown should receive the T2 point for declining causal attribution. Use separate assessors to check these cases before judging differences between presentations.

This dry run shows that one independent solver could recover the intended answers from the raw fixture. Codex was the sole scorer. It does not establish inter-rater agreement, human usability, timing differences or a graph advantage.

## Evidence limits

This fixture addresses single-decision review, linked evidence and revision handling. It contains no licensed feeds, private user data or real fills. A fixture check can establish internal consistency only. No interface implementation, participant session or workflow advantage is implied.
