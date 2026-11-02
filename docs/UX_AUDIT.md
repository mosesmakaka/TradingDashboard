# Ziidi Assist UX Audit

## Status and scope

This is the Phase 0, repository-based audit requested before design implementation. The user reviewed and approved the audit, selected 1M/3M/6M/1Y/All chart ranges, and chose to recolor brand surfaces with the blue Aurora accent. Those choices are recorded below; the dashboard still selects the latest market snapshot by default and retains all complete dated history. The application is an NSE portfolio-analysis dashboard, not a brokerage or order-execution product.

The audit includes a source review, existing tests, targeted characterization tests, source asset-size measurements, and a contrast calculation for representative declared token pairs. It is not a live-browser evaluation, accessibility certification, usability study, or production performance test. No UI, financial calculation, API, or deployment behavior was changed for this audit.

## Current experience map

| Surface | Current purpose and interaction |
|---|---|
| Portfolio overview | Latest selected market snapshot, portfolio value/return and cost context, status/pulse cards, dated snapshot provenance, and explicit Custom prices override. There is no snapshot-date chooser; the history chart has 1M/3M/6M/1Y/All view controls and defaults to All. |
| Portfolio signals | Rule-based insight cards with progressive disclosure, plus an optional portfolio Q&A area. |
| Performance | Value-versus-cost history, contribution/waterfall, per-stock gain/loss, and money-deployed visualizations. Historical points come from stored dated data; incomplete quote coverage is excluded rather than filled with invented prices. |
| Allocation | Account split, sectors, and concentration. |
| Watchlist / market reference | Search saved reference instruments and pin items on this device. Dated snapshots are not live streaming quotes. |
| Holdings | Searchable holdings, portfolio metrics, and quote/range context. |
| Risk and scenarios | User-controlled scenarios, a stress grid, and available sell-side liquidity context. |
| Costs | Trade-fee and order-size visualizations. |
| Records | Trade ledger, M-Pesa statement import when supported by the private account service, dividend calendar, open items, receipts/orders data, snapshots, and provenance. |
| Settings and navigation | Display settings for theme, density, and color-blind palette; a searchable, static section-navigation dialog; responsive bottom navigation and a More menu. |
| Account / offline | Separate login and account-management pages, a PWA/offline shell, and a standalone build. |

The dashboard uses HTML, CSS, and browser-native JavaScript with hand-built SVG charts. The service layer is Node.js / Cloudflare Workers with D1. No UI framework or TypeScript build is present. `public/js/app.js` orchestrates UI state and rendering; `calc.js`, `charts.js`, `insights.js`, `market-history.js`, and `ai.js` separate calculations, SVG, derived observations, history, and Q&A concerns.

## Findings

| # | Finding | Evidence and impact | Phase 0 recommendation |
|---|---|---|---|
| 1 | Latest-price selection and history display are separate concerns. | `public/index.html` has no snapshot date selector. The chart's 1M/3M/6M/1Y/All controls filter the displayed points only; All is the default, stored complete history remains intact, and no price data is fabricated. | Keep the latest market snapshot selected for current portfolio value. Treat chart ranges as a view filter only, relative to the newest complete plotted point. |
| 2 | The overview still carries many simultaneous concepts and actions. | The header combines account actions, price mode/status, currency, settings, and refresh where available. The overview then presents multiple KPI/pulse cards and follow-on insight content. On smaller screens the bottom dock and More menu reduce the visible navigation set, but the page remains long. | Prioritize a glanceable hierarchy and progressive disclosure; keep provenance and financial definitions available without making every supporting detail compete with the headline. |
| 3 | Section naming is inconsistent across navigation, headings, and the command dialog. | The nav says “Overview,” the destination uses summary/portfolio language, and the dialog uses “Summary,” “Analyst notes,” “Watchlist and market reference,” and “Records and import.” | Agree on one short label per destination and reuse it across navigation, headings, dialogs, and assistive names. |
| 4 | The command dialog is searchable navigation, not a full command palette. | `#commandDialog` filters a fixed list of section links. It does not search holdings/instruments or offer contextual actions; M-Pesa import is not a direct destination in its list. | Keep the current small navigation affordance unless a tested action model is defined. Do not imply a full command/action system in its label. |
| 5 | Some visual labels are static despite data-dependent states. | The Performance panel title is “Where the loss comes from” even when the portfolio is not at a loss. | Use neutral, state-aware wording (“What changed your value”) or derive the title from the displayed data, without changing calculation semantics. |
| 6 | Motion is present and honors the OS reduced-motion preference, but is not yet a unified, user-controlled system. | Chart draw/rise/donut/dot animations, skeleton shimmer, pulse-card arrivals, section reveals, hero halo, dock transitions, and interactive transitions use several hard-coded timings/easings. Some animate width/background-position/box-shadow, not only transform/opacity. Reduced-motion CSS and a JavaScript preference check are present; there is no Full/Reduced/Off setting, Calm Mode, or explicit tab-visibility pause policy. | Centralize motion tokens and durations before adding new animation. Keep all financial changes immediate; use motion only for orientation/state feedback. Preserve the OS reduced-motion path and add a user override only after reviewing its default and persistence. |
| 7 | Visual tokens and legacy component styling overlap. | `public/index.html` loads `styles.css` before `design-tokens.css`. `styles.css` contains legacy palette declarations in more than one root block; the later semantic token file currently participates in final cascade. Login/manage pages load tokens alongside their own inline styles. | Treat cascade/order as a migration, not a link-order-only change: map legacy aliases and component styles before moving tokens to the first stylesheet. The codebase has no TypeScript build, so a typed TS token file would introduce a new toolchain and is not a drop-in addition. |
| 8 | Brand color is now distinct from financial meaning. | By user choice, the logo, primary actions, and selected brand surfaces use the shared blue accent; green remains the positive-value semantic color and red remains loss. | Keep the blue brand and green/red data semantics separate across dashboard, auth, and PWA assets. |
| 9 | Theme preference is applied after JavaScript starts, and browser chrome color is static. | Theme/density/color-blind preferences live in the dashboard settings and are applied from `app.js`; there is no pre-paint preference bootstrap. The three HTML entry pages each have a fixed light `theme-color`. A saved dark choice can therefore briefly show the default palette. | If approved, apply stored/system theme before first paint and update the browser `theme-color` consistently on dashboard, login, and account management. |
| 10 | Asset URL conventions are mixed and subpath behavior is unverified. | Dashboard CSS/JS are relative while its manifest/icon references are root-absolute; login/manage use root-absolute assets. PWA/service-worker paths are also rooted. | Treat root hosting as the current assumption. Add a path-prefix test before claiming subpath hosting support; do not silently rewrite URLs during visual work. |
| 11 | Several requested behavioral-design controls are not present. | No privacy value mask, Calm Mode, or selectable motion preference was found. Existing density, theme, color-blind display, and OS reduced-motion support are present. | Evaluate these as distinct, opt-in controls with clear local persistence and no hidden data suppression. Define how privacy mode affects exports/printing and screen-reader labels before implementation. |
| 12 | Static and generated inline styles remain. | `index.html` has inline layout styles; renderers also emit data-driven SVG/row styling from JavaScript. | Remove static inline styles where it improves consistency, but preserve SVG data-driven styling where needed; avoid a blanket rewrite that obscures chart values or creates extra abstraction. |
| 13 | Responsive, accessibility, and performance quality are not fully measured. | Semantic headings, native dialogs, status/live regions, keyboard shortcuts, focusable controls, and reduced-motion fallbacks exist. No Lighthouse, axe, screen-reader, 5-user usability, CLS/LCP/INP, long-task, or frame-rate result is available in this repository audit. | Record the current baseline in a real browser at representative mobile/desktop sizes and use an accessibility/performance check before setting release budgets. |

## Contrast sample

Ratios below are calculated from the declared sRGB hex tokens using the WCAG relative-luminance formula. Each row is the lowest ratio among the checked text/semantic foregrounds on their representative surface in that palette; it is not an exhaustive audit of every component, hover, chart label, gradient, or rendered state.

| Palette | Lowest checked pair | Ratio |
|---|---|---:|
| Light | Secondary text `#526779` on surface `#ffffff` | 5.87:1 |
| Dark | Secondary text `#a4b3c0` on surface `#141f2a` | 7.77:1 |
| Light, color-blind | Gain `#0072b2` on surface `#ffffff` | 5.19:1 |
| Dark, color-blind | Loss `#e69f00` on surface `#141f2a` | 7.40:1 |

These token-pair results clear 4.5:1 for the checked normal-size text colors. They do not establish that all actual text, chart marks, focus indicators, or state combinations pass contrast requirements. Existing UX tests include palette assertions; no browser accessibility scanner has been run.

## Source weight and runtime performance

| Assets | Files | Raw source bytes | Gzip bytes |
|---|---:|---:|---:|
| `public/js/*.js` | 6 | 149,084 | 41,453 |
| `public/css/*.css` | 3 | 55,398 | 12,360 |
| Combined | 9 | 204,482 | 53,792 |

These are source-file byte counts compressed as concatenated assets, not measured browser transfer sizes; HTML, data, server responses, caching, and compression negotiation are excluded. No runtime LCP/INP/CLS, long task, chart-frame, or memory measurement was made. There is no verified Lighthouse/axe browser harness in the current test setup, so those results are intentionally reported as unmeasured rather than estimated.

## Characterization coverage added

Before any calculation or screen refactor, tests now pin current behavior for an empty account, a single holding valued from a custom-price input, and a missing-quote fallback. Insight tests pin the empty-account message, single-position headline, insight ordering/titles, and concentration evidence. Existing calculation, history, and insight tests continue to cover the representative multi-holding portfolio and historical data. These tests are characterization only: financial formulas and insight behavior were not changed.

## Decision record and validation

The user approved this audit, chose selectable chart ranges, and selected the global blue-accent brand treatment. The chart still opens on the latest market snapshot; the range controls affect only the time span drawn. The green gain/loss semantics are retained.

Phase 0 itself changed only audit and characterization files. The approved follow-up implementation adds the chart-range view filter and recolors brand surfaces; it does not change calculations, add dependencies, refresh market data, or deploy.

## Follow-up implementation status

The approved follow-up also adds device-local System/Reduced/Off motion settings, Calm mode, a temporary privacy shield, and direct focus/M-Pesa actions in the searchable keyboard palette. Motion uses shared duration/easing tokens and chart/skeleton effects use opacity and transform; reduced-motion and calm states disable or collapse decorative movement. Privacy mode hides the dashboard and remains in effect for print until the user closes its native dialog. These controls do not change calculations or stored portfolio data. Tests cover markup, preference wiring, motion fallbacks, and print shielding; a live-browser accessibility and visual check remains unmeasured.
