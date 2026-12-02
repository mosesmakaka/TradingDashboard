# Environment and Repository Baseline

**Evidence date:** 2026-12-02. Evidence labels: `STATIC` means inspected local source/configuration; `RUNTIME` means directly observed command/tool output; `DOCUMENTED` means an existing project record; `USER-CONFIRMED` means the founder's recorded choice, not independent provider verification.

## Repository identity

| Item | Observation | Class |
|---|---|---|
| Checkout | `/Users/moses/Documents/Codex/2026-12-02/t/TradingDashboard` | Runtime |
| Remote | `https://github.com/mosesmakaka/TradingDashboard.git` | Runtime/config |
| Branch / revision | `main` / `dc58a8582c053c630cd1f79a3b29b7f8d640e71c` (`Harden reliability and dependency checks`) | Runtime |
| Remote tracking | At preflight `origin/main` matched local HEAD; this says nothing about a deployment revision | Runtime |
| Initial working tree | Existing P01 documentation edits only; retained throughout P02 | Runtime |
| Tracked files | 314 at inventory time | Runtime (`git ls-files | wc -l`) |
| Submodules | `git submodule status` returned no entries | Runtime |
| LFS | Not verified: `git-lfs` unavailable | Not accessible |
| Tags/worktrees | No tags listed; one worktree listed | Runtime |
| Nested agent instructions | Root `AGENTS.md` present; nested instruction coverage not exhaustively audited | Static / incomplete |

## Toolchain and verification environment

- macOS; git 2.50.1. Xcode 26.5 (17F42) and iOS SDK 26.5 were available in the P01 check. `xcodebuild` failed while compiling the asset catalog after CoreSimulator services became unavailable; no complete app build was established.
- A bundled Node executable at `/Applications/ChatGPT.app/Contents/Resources/node` reported v24.22.3. `npm` was not on PATH and no `node_modules` directory was present in the checkout at P01 preflight. The declared WebAuthn dependency therefore could not be resolved by that local test run.
- After the initial P01 baseline, a temporary npm CLI and partial dependency tree were created under `/private/tmp` and the ignored checkout `node_modules`; neither `package.json` nor `package-lock.json` changed. The npm 12 install completed but skipped optional platform package setup under its lifecycle policy. The npm 11 install was interrupted before completion. From the available partial tree, the existing Node suite loaded 210 tests: 205 passed; 5 Node local-server cases failed before assertions because the sandbox denied listening on `127.0.0.1` (`EPERM`). See [Evidence Reconciliation](EVIDENCE_RECONCILIATION.md).
- The P01 full Node run had 192 total: 189 pass, 3 fail on missing `@simplewebauthn/server`. Focused tests recorded there passed 66/66. Fixture/zero-billing checks and `plutil -lint ios/ZiidiAssist.xcodeproj/project.pbxproj` passed. These are prior local results.
- Latest project history records a separate successful Node 26.13.1 `npm ci`, 210/210 tests, interface checks, build, 5/5 browser tests, dependency audit, and Wrangler dry-run. That is project documentation about a prior environment; it was not independently reproduced here.
- Physical-device, VoiceOver, current deployment, live provider, production DB/migration, and account billing state were not inspected.

## P01 prerequisite check

P01 files found and read: root `AGENTS.md`; `docs/engineering/CONSTITUTION.md`; existing `docs/PRODUCT_VISION.md`; `docs/MASTER_ROADMAP.md`; `docs/agent/CURRENT_STATE.md`; `IMPLEMENTATION_LOG.md`; `PROMPT_REGISTRY.md`; `NEXT_MISSION.md`; and `docs/IMPLEMENTATION_STATUS.md`. They exist and apply. The vision, roadmap, and status locations differ slightly from the P02 suggested paths. P01 says **IMPLEMENTED — VERIFICATION INCOMPLETE**, consistently with its local build/test evidence. P02 proceeds within those principles.

## Access boundaries

No credentials or real portfolio records were read. No remote GitHub API, Cloudflare account, live application endpoint, provider account, or production database was queried as part of this snapshot. No paid inference or deployment was invoked. Network/provider behavior and current production state are therefore unverified.
