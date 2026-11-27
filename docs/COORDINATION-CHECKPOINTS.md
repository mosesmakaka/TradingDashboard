# Coordination checkpoints — entry/exit criteria

This file defines the checkpoint gates Agent 9 enforces. It is additive: it records criteria only and does not modify agent code, builds, tests, or documentation owned by Agents 1–8.

## Gate policy
- No agent may claim "complete" on a milestone without Agent 9 checkpoint sign-off.
- Entry criteria must be confirmed met (with Agent 6) before an agent starts a new phase.
- Exit criteria and verification results must be recorded before a checkpoint moves to Complete.
- Zero-billing audit and privacy audit must PASS (or be NOT RUN with a recorded reason) at every checkpoint.
- Nothing may be overwritten. Agent 9 writes checkpoint logs and progress reports only.

## Checkpoint CP-001 — Baseline tracking established (2026-11-27)

**Purpose:** Establish checkpoint tracking and record the observed baseline state of all in-progress agent work on branch `ios/portfolio-replay`.

**Entry criteria:**
- [ ] docs/CHECKPOINT-LOG.md, docs/AGENT-STATUS.md, docs/COORDINATION-CHECKPOINTS.md created
- [ ] docs/PROGRESS-REPORTS/ directory created
- [ ] Current git branch, staged and unstaged diffs inspected

**Exit criteria:**
- [ ] Baseline agent status matrix recorded in docs/AGENT-STATUS.md
- [ ] Baseline checkpoint entry recorded in docs/CHECKPOINT-LOG.md
- [ ] Dated user progress report delivered in docs/PROGRESS-REPORTS/CP-001-report.md
- [ ] Approval gate watchlist initialized

**Verification (Agent 9 observation only, no builds/tests run):**
- [ ] Xcode build: NOT RUN
- [ ] Node tests: NOT RUN
- [ ] Privacy audit: NOT RUN
- [ ] Zero-billing audit: NOT RUN

**Next action:** Deliver CP-001 report to user; confirm entry criteria with Agent 6 before any agent starts a new phase.

## Planned checkpoints (derived from docs/IMPLEMENTATION_STATUS.md project records)

These are planned, not yet entered. Criteria will be confirmed at the time each checkpoint is opened.

### CP-002 — Document Desk slice acceptance
Sample-vs-connected sample comparison, dates/citations/privacy masking, Device Desk rerun on device.

### CP-003 — Living portfolio card and privacy
Missing observations, accessible values, account switching, scrubbing. Review staged and unstaged diffs before checkpointing this separate work.

### CP-004 — Watchlist widget
Reproduce reported Home Screen widget failure; verify saved pins and sharing on/off; compare signed app and extension entitlements with shared suite.

### CP-005 — Connected records and research
Exercise success, expired session and error paths against a dedicated account.

### CP-006 — Native services and security
Verify target membership, callers, privacy and tests for untracked `ios/ZiidiAssist/Security/` and `ios/ZiidiAssist/Services/` before assigning feature credit.

### CP-007 — Distribution
Verify distribution entitlements, archive, account management, privacy disclosures and release review.

### CP-008 — Pending mission scope
Trackable native themes, saved dashboard workspaces, custom visual asset library, weighted heatmaps, company profiles, Portfolio Galaxy, health rings, Dividend Garden, global observatory, calendar, journal, Investor Wrapped and sourced contextual AI as separate milestones.

## Approval gates requiring user decision (watchlist)
None initialized at CP-001. Items to add as they arise: paid infrastructure (R2, Vectorize, paid Workers AI), private document hosting without encryption+consent, production scraping with unclear terms, APNs configuration.
