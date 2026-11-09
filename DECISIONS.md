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
- Figma is optional at the user's direction. The review prototype is ready from existing repository tokens and verified behavior, refined with the user's preferred soft pastel reference; it awaits explicit approval before app implementation.

### Roadmap gates
- No frontend redesign implementation before explicit approval of the complete desktop and mobile design prototype.
- No direct push to `main`; use feature branches and PRs.
- Staging verification uses paper/sandbox data only. No live trade.
- Production changes, DNS, spending, and real-user messaging each require their own approval.

### Product and technical audit (main at 4039a7c954a9ef914659e149e888df7c318c1bd6)
- **Screens/workflows:** README and `public/index.html` document summary, analyst notes, performance, allocation, watchlist/reference, holdings, risk, costs, records/M-Pesa reconciliation, login, and account management. The user supplied a preferred soft mint/sky/lilac visual reference; the review prototype adapts its visual language while retaining Ziidi's blue action color and financial status semantics.
- **Runtime/contracts:** Browser-native HTML/CSS/JavaScript is served by both `server.js` and Cloudflare `worker.mjs`; dashboard root, private account data, and `/api/*` require a passkey session. Worker endpoints include `/api/health`, `POST /api/refresh`, `POST /api/mpesa/preview|import|reconcile|delete`, and `POST /api/insights`; `/data/portfolio.json` and `/data/prices.json` are authenticated. Mutating browser requests check same-origin; M-Pesa import/reconcile/delete require explicit consent/confirmation.
- **Data/auth:** D1 migrations define users, per-user `user_dashboard_data`, passkey credentials, hashed sessions, challenges, invites, email tokens, rate limits, and shared market-cache metadata. Session tokens are hashed in storage; browser cookies are HttpOnly and SameSite=Strict (Secure on HTTPS), with a 12-hour session TTL. Current audit found no assumed schema change.
- **Market data/calculations:** RapidAPI is preferred when its server-side key exists; MansaAPI is fallback. Public NSE quotes use a 30-minute shared cache; refreshed snapshots are stored per account with provider timestamps. Missing quotes fall back to a clearly estimated last-trade price; historical snapshot gaps are omitted rather than interpolated. Calculation coverage includes positions, cash and returns, waterfall, concentration/sector exposure, ranges, daily moves, fees, dividends, scenarios/sensitivity, order-book sell impact, and dated history.
- **Privacy/external services:** Passkey-protected account data is not cached by the service worker; only allowlisted generic shell assets are cached. The optional Anthropic insight route sends the supplied portfolio context and question server-side when used. No OpenAI Ads Pixel or Conversions API pattern was found; do not add ad measurement until purpose, success events, consent/opt-out behavior, and the exact data shared with OpenAI are approved.
- **Verification evidence:** Six existing suites cover calculations, market data, M-Pesa import/reconciliation, server/auth/tenant isolation, PWA cache boundaries, and UX/accessibility contracts. CI runs build and tests on Node 22.x and 24.x. The deployed Worker is still version 32 at 100%; Cloudflare reports Wrangler as deployment source, but not its Git SHA. A read-only browser visit to the live root redirected to the passkey sign-in screen; no account credentials or portfolio data were accessed.
- **Remaining audit/design checks:** The real signed-in UI, first-run onboarding, desktop/mobile behavior with actual account data, assistive technology, and staging workflows remain unverified. The local review prototype uses labeled illustrative values and is awaiting the user's explicit design approval.

- **Browser review:** direct rendered-browser inspection of the public Worker root showed a redirect to the passkey login screen. No credentials were entered and no portfolio records were accessed. BrowserAct CLI is not installed and `uv` is unavailable; ProductOS's browser actions require a project execution context, which remains intentionally uncreated. The user environment's browser was used for the read-only check.
- **Ads conversions:** the named setup guidance applies to advertiser event measurement, but the product brief defines a private personal financial dashboard and no ad-conversion purpose or consent/opt-out path. No Pixel/CAPI code or analytics package matched in the reviewed app/config files. Defer instrumentation until the user approves purpose, events, and exact data sent.

### Backlog correction
- The brief `docs/NEXT_IMPROVEMENTS.md` was stale against later commits and `docs/PRODUCT_REDESIGN_PLAN.md`: accessible data-table disclosures and the motion/privacy/navigation updates are already recorded as implemented. Do not reopen completed work without a fresh code-level gap.
- Retain current open gaps as candidates for audit and design: consistent currency/date/source formatting, navigation label consistency, empty-account and real-data layout review, and real-browser accessibility/visual/performance evidence. Verify each against current source before implementation.

### Tools used
- GitHub: repository metadata, main branch, branches, open-PR search, README, package/configuration, CI workflow, test inventory, and product documentation (read-only).
- ProductOS: organization/project/repository discovery (read-only).
- Figma: authenticated account/plan status (read-only).
- Cloudflare: account, Worker script, deployment/version metadata, Workers subdomain, and public deployment routing (read-only).
- Browser: read-only visit to the public Worker root confirmed a passkey sign-in redirect; no sign-in or private account access.
- Linear: created the TradingDashboard roadmap project and five milestones.
