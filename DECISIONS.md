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
- Figma is optional at the user's direction. The user approved the soft mint/sky/lilac design direction on 2026-11-09; implementation began on feature branches after that approval.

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
- **Remaining audit/design checks:** The real signed-in UI, first-run onboarding, desktop/mobile behavior with actual account data, assistive technology, and authenticated staging workflows remain unverified. The user approved the responsive prototype direction on 2026-11-09; the all-listings research page was added from the user's sketch.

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


## 2026-11-09 — Design approval, preview isolation, and tool review

### Design and implementation
- The user approved the soft mint/sky/lilac direction and confirmed Figma is optional. The design gate is passed.
- [PR #18](https://github.com/mosesmakaka/TradingDashboard/pull/18) contains the approved dashboard restyle. [PR #19](https://github.com/mosesmakaka/TradingDashboard/pull/19) adds the NSE market-research page and Business Daily headlines. Both remain open; neither is merged.
- PR #19's initial GitHub Actions run was Node.js CI run #96. After the per-listing research-guidance update, run #99 passed on Node 22 and 24.
- Themely displayed the "NSE Portfolio — Soft Mint Analytics" token set as a visual direction check. It did not introduce a new API, data, or production change.

### Staging and privacy
- A Cloudflare Worker Preview is live at https://tradingdashboard-market-research-nse-portfolio-dashboard.moseskax.workers.dev. Its build uses `wrangler.preview.toml` and the generated `dist/preview-public` assets, not the production Wrangler configuration.
- Created a dedicated D1 database named `nse-portfolio-dashboard-staging` and applied the existing `0001_initial.sql` and `0002_multi_user.sql` migrations. The stage contains one legacy owner row and zero portfolio-data, credential, or session rows.
- The repository's bundled portfolio data contains account-specific trades, so the preview asset builder replaces it with an empty sandbox portfolio and removes stored quote, watchlist, and price-history data before deployment. The preview files are visibly labeled "Sandbox preview only".
- A one-time `AUTH_SETUP_TOKEN` is stored only in Cloudflare's secret preview-build settings. It is not committed or recorded here. The user can use the token shared in this task to create a passkey for this isolated preview.
- The latest production deployment remains the pre-existing Worker version at 100% traffic. No production deploy, DNS change, or live trade occurred. Cloudflare D1 pricing includes this second database on both Free and Paid plans; the staging checks use only included capacity.

### Named tool review
- The standalone BrowserAct CLI and `uv` are unavailable. ProductOS's built-in browser actions require a ProductOS project execution context; none was created or imported under the user's restriction. Use the available browser UI for the preview instead.
- No OpenAI Ads Pixel or Conversions API pattern exists in the reviewed repository. No measurement was added: the app is a private financial dashboard, and there is no approved advertising purpose, conversion event, or consent/opt-out path. Current OpenAI Ads documentation instructs advertisers to load the measurement pixel only after collecting any consent required for measurement.
- Figma was not used, as the user explicitly said it was unnecessary.

### Current release gates
- Authenticated staging verification still needs a first sandbox passkey and browser review of the signed-in dashboard and market page.
- PR review/merge, production release, DNS, spending beyond included platform capacity, and messaging real users remain separate gates.


### Per-listing research guidance update (2026-11-09)
- The user asked that the NSE research page give an overview and advice for each listing using trends and news, including Business Daily. Expanded the selected-listing research panel with trend-aware prompts and related-headline context; no-history/no-match states remain explicit.
- Because the current page has incomplete inputs and no suitability or risk-profile assessment, keep guidance general and evidence-linked: suggest checking volume/liquidity, issuer results, and NSE disclosures as context. Do not present forecasts, causal claims, personalized portfolio advice, or buy/sell/hold instructions.
- CMA Kenya investor guidance says investors should use CMA-licensed investment advisers. A regulated-advice scope needs separate legal/product review. Source reviewed: https://www.cma.or.ke/investor-information/
- Updated the per-listing copy and `docs/UX_DECISIONS.md` through the GitHub connector on the PR #19 feature branch; updated ZII-11 in Linear. CI run #99 passed. Cloudflare's preview bot reports a successful build from commit 19c7e80; browser UI confirmed the preview news endpoint rejects unauthenticated requests with a passkey sign-in message.
- No production change. PR #19 remains open and unmerged.
