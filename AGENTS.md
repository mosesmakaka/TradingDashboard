# TradingDashboard engineering instructions

TradingDashboard is an NSE portfolio and market-research product. Its strategic direction is a Financial Intelligence Operating System. Treat that identity as a product vision, not a claim that proposed capabilities are implemented.

## Before changing code

- Read this file, `docs/engineering/CONSTITUTION.md`, `docs/agent/CURRENT_STATE.md`, and the applicable domain records. Check branch, commit, staged and unstaged changes first. Preserve existing contributor work.
- Trace the relevant entry points, callers, contracts, data assumptions and failure paths before editing. Prefer incremental changes that fit the current architecture.
- Use verified values and explicit sample, missing, estimated and stale states. Keep units, currency, dates, denominators and source provenance clear. Do not invent financial data or imply guaranteed outcomes.
- Keep private data scoped to its account. Do not expose credentials, account data, signing identities or device identifiers in source, logs, screenshots or documentation.
- Do not deploy, publish, spend money, change production data or credentials, execute trades, force-push, or merge into protected branches without the founder's explicit authorization.

## Repository map and verification

- `ios/` contains the SwiftUI iPhone app and WidgetKit extension.
- `public/`, `src/`, `scripts/`, `server.js`, `worker.mjs` and `central-intelligence/` contain the web, shared JavaScript, Node and Cloudflare Worker code.
- `migrations/` contains D1 migrations. `docs/` records product, design, architecture, API, financial methodology, release and coordination knowledge.
- Use `npm test` for the Node suite, `npm run build` for the web/standalone build, and `npm run test:browser` for Playwright. Follow the relevant Xcode scheme in `ios/README.md` for native builds. Confirm the current toolchain before claiming a check ran.
- A parse, build, test, physical launch and verified user workflow are separate evidence. Report exact commands and limitations.

## Git workflow

- Fetch the remote at the start of repository work and before publishing a checkpoint. Compare the task branch with its upstream and `origin/main`. Use a task branch for routine Codex commits and pushes.
- Commit each coherent, reviewed checkpoint as work completes or at handoff. Stage only owned changes for that checkpoint, preserve other contributors' edits, and check the staged diff for whitespace and private data. Use a descriptive subject and keep applicable engineering records current.
- Push completed checkpoints with a normal fast-forward push. If remote work diverges or ownership is unclear, record the conflict and preserve both sides. A push to protected `main` requires explicit authorization.

## Agent collaboration and attribution

- Apply the [collective intelligence and engineering ambition directive](docs/engineering/CONSTITUTION.md#collective-intelligence-and-engineering-ambition) across all authorised missions. Use complementary agent roles and evidence that can disprove material claims.

- For every user task, consult at least one independent Codex agent. When the work has independent parts, run them in parallel. For a small or sequential task, ask an agent for a focused review, alternative, or verification question so the user still gets a second perspective.
- Prefer the Google Antigravity CLI (`agy`) for independent agent consultation when it is installed and authenticated. If it is unavailable or authentication is blocked, use the available Codex subagent facility and report that fallback. Do not claim a provider or CLI was used unless verified.
- Keep shared-file edits coordinated. Assign agents bounded questions or files, synthesize their evidence, and review any proposed changes before integrating them.
- Credit each consulted agent by its displayed name and the specific work it contributed. Distinguish the primary agent's implementation and final review from delegated research, review, or edits. Do not claim a consultation that did not happen.

## Records and handoff

- Give the founder a progress report at each checkpoint. For TD-P01, report against the 15 directive criteria and state the baseline verification status. For TD-P02, report reviewed, partial and pending items against the 44-item view. Include what changed, verification results or blockers, and the published checkpoint when available.

- Update `docs/IMPLEMENTATION_STATUS.md` and the relevant product, design, architecture, API, methodology or decision record for significant work. Keep `docs/agent/CURRENT_STATE.md`, `IMPLEMENTATION_LOG.md` and `NEXT_MISSION.md` current across missions.
- Do not create duplicate sources of truth. Mark proposals, experiments, integrated features and verified/production capabilities distinctly.
- Before handoff, record unresolved failures, environmental blockers and the next executable step.
- Full enduring principles live in `docs/engineering/CONSTITUTION.md`.
