# TD-P06 Admission and Baseline

**Status:** admitted for read-only source reconstruction; no production or runtime inspection authorized.
**Recorded:** 2026-12-08 16:42 Europe/Berlin
**Purpose:** establish a reproducible repository baseline and preservation boundary before architecture claims are updated.

## Repository baseline

Copilot Agent 3 completed a fetch of `origin` and read-only Git inspection:

- Branch: `codex/td-p02-lifecycle`
- Upstream: `origin/codex/td-p02-lifecycle`
- Baseline `HEAD`: `e0d2cee973fc933027eeb465134682b20607cb6f`
- Upstream divergence at inspection: 0 ahead / 0 behind
- Staged paths: none
- Unstaged paths: 51
- Untracked paths: none

The 51 unstaged paths present at admission are listed below. They are pre-existing shared work and are explicitly outside P06's edit scope:

```text
central-intelligence/feed.mjs
central-intelligence/lab.mjs
central-intelligence/team.mjs
docs/API_CONTRACTS.md
docs/ARCHITECTURE.md
docs/IMPLEMENTATION_STATUS.md
docs/agent/CURRENT_STATE.md
docs/agent/IMPLEMENTATION_LOG.md
docs/agent/NEXT_MISSION.md
docs/agent/TD-P01_PROGRESS.md
docs/engineering/investigations/TD-P02/ACCEPTANCE_CHECKLIST.md
docs/engineering/investigations/TD-P02/ACCOUNT_DATA_LIFECYCLE.md
docs/engineering/investigations/TD-P02/AI_AND_BEHAVIOURAL_AUDIT.md
docs/engineering/investigations/TD-P02/API_AND_DATA_BOUNDARIES.md
docs/engineering/investigations/TD-P02/AUTHENTICATION_AUDIT.md
docs/engineering/investigations/TD-P02/ENGINEERING_REPORT.md
docs/engineering/investigations/TD-P02/EVIDENCE_RECONCILIATION.md
docs/engineering/investigations/TD-P02/FEATURE_REALITY_MATRIX.md
docs/engineering/investigations/TD-P02/FINANCIAL_AND_MARKET_AUDIT.md
docs/engineering/investigations/TD-P02/FIOS_CAPABILITY_MAP.md
docs/engineering/investigations/TD-P02/HIGH_RISK_SOURCE_REVIEW.md
docs/engineering/investigations/TD-P02/INVESTIGATION_PROGRESS.md
docs/engineering/investigations/TD-P02/NATIVE_APPLICATION_AUDIT.md
docs/engineering/investigations/TD-P02/OUTBOUND_INTEGRATIONS.md
docs/engineering/investigations/TD-P02/P03_HANDOVER.md
docs/engineering/investigations/TD-P02/QUANTITATIVE_VALIDATION.md
docs/engineering/investigations/TD-P02/QUOTE_REFRESH_FLOW_TRACE.md
docs/engineering/investigations/TD-P02/README.md
docs/engineering/investigations/TD-P02/RESOURCE_AND_COST_BASELINE.md
docs/engineering/investigations/TD-P02/ROUTE_CONTRACT_COVERAGE.md
docs/engineering/investigations/TD-P02/SYSTEM_ARCHITECTURE.md
docs/engineering/investigations/TD-P02/TECHNICAL_FINDINGS.json
docs/engineering/investigations/TD-P02/UNRESOLVED_QUESTIONS.md
docs/engineering/investigations/TD-P02/WEB_APPLICATION_AUDIT.md
docs/engineering/investigations/TD-P05/MASTER_BLUEPRINT.md
docs/trader-research-api.md
ios/ZiidiAssist/CentralResearchAPI.swift
ios/ZiidiAssist/CentralResearchPanels.swift
ios/ZiidiAssist/Connection.swift
ios/ZiidiAssist/Dashboard.swift
ios/ZiidiAssist/DashboardAdapter.js
ios/ZiidiAssist/DashboardHome.swift
ios/ZiidiAssist/DesignSystem.swift
ios/ZiidiAssist/MarketLabVisuals.swift
ios/ZiidiAssist/MarketNews.swift
ios/ZiidiAssist/MarketRecords.swift
ios/ZiidiAssist/PerformanceJournal.swift
ios/ZiidiAssist/ResearchLab.swift
ios/ZiidiAssist/TodayWorkspace.swift
scripts/mpesa-import.js
scripts/performance-ledger.js
```

## Preservation and evidence rules

- Do not modify, stage, rename, reset, stash, or reformat any path listed above. The next Git inspection and all Git mutations remain Copilot Agent 3's responsibility.
- Treat the recorded `HEAD` as the reproducible committed baseline. If a P06 claim also uses the current worktree, label it as a separate uncommitted observation and identify its path and observed content; do not silently conflate it with `HEAD`.
- Restrict this admission to local repository documentation and source/configuration review. No external production, account, deployment, provider, or runtime observations are authorized by this record.
- Do not run builds or tests as part of this source-only admission. A future verification step must state its scope, command, environment, permission requirements, and relation to the recorded baseline.
- P06 may add only its own records under `docs/engineering/investigations/TD-P06/`. Any needed edit elsewhere requires a separately reviewed, exact-path scope and preservation check.

## Roles and consultation

- **Agent 1 — Codex:** own architecture source reconstruction and evidence synthesis.
- **Agent 2 — Agy:** unavailable in this environment; the earlier CLI attempt failed before returning a review.
- **Agent 3 — Copilot:** owns Git; independently reviewed the P06 handover and found the P01 historical-baseline wording issue that was corrected. Copilot also flagged and helped correct the TDCollective template link before publication.

This admission satisfies the baseline, preservation, evidence-scope, role-assignment and external-observation constraints for a local read-only P06 investigation. It does not assert that P06 is complete or authorize implementation, deployment, or production access.

## First P06 review and progress

Agent 1 created the [source boundary map](SOURCE_BOUNDARIES.md), separating the three server entrypoints, their configured stores and the unverified deployment topology. The admission manifest contains 51 paths; a local count confirmed all 51 entries are present.

Copilot Agent 3 independently reviewed the map and found two wording issues: `/v1/answer` is publicly dispatched while only its optional AI enhancement is gated, and the linked P02 investigation files are dirty worktree records rather than checked-in baseline evidence. Agent 1 corrected both descriptions and independently rechecked the route and relative source targets. Copilot's final follow-up review could not complete because its CLI reported that the monthly quota had been exceeded; its post-correction sign-off is therefore pending. No Agy review was returned.

The next review checkpoint must validate these corrections after Copilot is available again. The two P06 investigation records were created after the recorded Git snapshot and have not yet been published. The 51 protected worktree paths remain outside the scope of any P06 commit.

## Next investigation slice

Use the P02 [system architecture](../TD-P02/SYSTEM_ARCHITECTURE.md) and [route coverage](../TD-P02/ROUTE_CONTRACT_COVERAGE.md) as worktree investigation leads; both files are in the 51-path unstaged set, so they are not evidence from the recorded `HEAD` until their committed versions are checked through Agent 3's Git workflow. The P03 [architecture acceptance review](../TD-P03/ACCEPTANCE_REVIEW.md) is a predecessor reference. Reconstruct entrypoints and deployment boundaries from the committed baseline, then reconcile architecture-relevant worktree changes only through a separately attributed review. Record coverage and unresolved evidence before proposing a target architecture.
