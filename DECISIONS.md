# Decisions

## 2026-11-09 — Roadmap setup and current-state refresh

### Product scope
- Keep Ziidi Assist a personal, private NSE portfolio companion that explains recorded positions and dated market snapshots.
- Preserve its existing no-order-execution boundary, KSh ledger semantics, passkey authentication, tenant isolation, and market-data provenance.
- Keep the existing vanilla HTML/CSS/JavaScript, Node.js, Cloudflare Workers, and D1 architecture unless the audit demonstrates a concrete need to change it.
- Do not invent live prices, interpolate missing history, or present scenario outputs as forecasts.

### Verified baseline
- Repository: private `mosesmakaka/TradingDashboard`; default branch `main`.
- `main` currently points to `4039a7c954a9ef914659e149e888df7c318c1bd6` (2026-11-09), “Apply shared Ziidi Assist product polish.”
- Current GitHub search returned no open pull requests. The prior report of an open PR is stale.
- The `main` branch is not protected. Follow the user's feature-branch and pull-request rule; changing repository protection settings is outside this roadmap.
- Runtime and checks: Node.js 22+, Cloudflare Worker with D1, `npm test` (`node --test`), and CI on Node 22.x and 24.x with build and test steps.
- Existing docs and source already describe substantial functionality, including holdings, performance, allocation, risk scenarios, records, M-Pesa reconciliation, PWA behavior, and account isolation. This roadmap is additive; it is not a ground-up rebuild.
- No local checkout of this private repository is attached to this task. Baseline review used the connected GitHub read tools; documentation edits are on a feature branch for review.

### Deployment check
- Cloudflare confirms a Worker named `nse-portfolio-dashboard` and D1 binding exist.
- Read-only deployment metadata shows version 32 at 100% traffic, created 2026-11-09 06:12:55 UTC. Its configured bindings include D1 and server-side secret bindings; no secret values were read.
- The deployment timestamp follows the current `main` commit by about 28 seconds, but the deployment/version metadata does not expose the source Git SHA. Therefore the exact deployed commit and live UI are not verified.
- No Cloudflare configuration, deployment, DNS, or production resource was changed.

### Integration gates
- ProductOS repository discovery returns the private TradingDashboard repository, so discovery is functioning. The available ProductOS interface does not expose the GitHub grant's exact scopes. Do not change permissions, create a ProductOS project, or import the repository without separate explicit approval.
- ProductOS reports no projects in the granted organization.
- Figma authentication is available on the Starter plan with a Full seat. A prior attempt was rate-limited, and the exact design file URL/key is not present in the available conversation context. Confirm access only after the user identifies the source file; do not invent a replacement design or purchase an upgrade.

### Roadmap gates
- No frontend redesign implementation before explicit approval of the complete Figma prototype.
- No direct push to `main`; use feature branches and PRs.
- Staging verification uses paper/sandbox data only. No live trade.
- Production changes, DNS, spending, and real-user messaging each require their own approval.

### Backlog correction
- The brief `docs/NEXT_IMPROVEMENTS.md` was stale against later commits and `docs/PRODUCT_REDESIGN_PLAN.md`: accessible data-table disclosures and the motion/privacy/navigation updates are already recorded as implemented. Do not reopen completed work without a fresh code-level gap.
- Retain current open gaps as candidates for audit and design: consistent currency/date/source formatting, navigation label consistency, empty-account and real-data layout review, and real-browser accessibility/visual/performance evidence. Verify each against current source before implementation.

### Tools used
- GitHub: repository metadata, main branch, branches, open-PR search, README, package/configuration, CI workflow, test inventory, and product documentation (read-only).
- ProductOS: organization/project/repository discovery (read-only).
- Figma: authenticated account/plan status (read-only).
- Cloudflare: account, Worker, deployment, version, and binding metadata (read-only).
- Linear: created the TradingDashboard roadmap project and five milestones.
