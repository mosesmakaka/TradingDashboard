# Web Application Audit — Source Review

## Runtime shape

The web app is served as same-origin static HTML/CSS/JavaScript with `public/js/app.js` driving the dashboard and `public/js/calc.js` / `charts.js` providing shared calculation and SVG rendering modules. `src/overview.jsx` and the generated `public/js/overview.js` support the overview view; the generated bundle is not treated as an independent source implementation. Main account data is fetched from authenticated `/data/portfolio.json` and `/data/prices.json`; mutations and refreshes go through same-origin API routes.

## Dynamic rendering and input handling

- `public/js/charts.js` defines a shared `esc()` that encodes ampersand, angle brackets and double quotes. User-facing labels, chart titles, SVG text and ARIA strings inspected in the chart builders pass through it. Numeric coordinates and color values are interpolated as SVG attributes from internal chart models; caller-side validation and the existing chart tests are relevant boundaries.
- A repository search of authored browser source found direct HTML insertion sites in `public/js/app.js`; the checked source JSX uses React rendering, and generated `public/js/overview.js` was treated as build output. Chart builders return SVG markup and escape their text/ARIA labels. M-Pesa descriptions, transaction IDs and dates are escaped in preview/history/reconciliation rows. The lightweight markdown renderer escapes source text before adding only `<strong>`, `<p>`, and `<ul>/<li>` markup.
- A few ticker fields are still interpolated without HTML escaping in holdings, dividend, and order/receipt templates (`public/js/app.js`, around lines 580–785). Normal M-Pesa trade reconciliation requires the ticker to exist in the account's reference-stock map, and broker-order normalization uses a strict symbol pattern. Market quote normalization itself accepts any ticker up to 40 characters that contains no ASCII controls; quote snapshots do not update the separate `prices.stocks` reference map. No path from a hostile external quote ticker to those raw ticker cells was established, and no attacker-controlled cross-account trade write was found. This is a defense-in-depth encoding gap, not a confirmed exploitable XSS finding. Encode these text fields at the sink and test them with hostile strings before treating this area as closed.
- Remaining work: trace all account fields and error messages beyond these principal templates; review CSS/SVG attribute domains and all authentication/manage pages; exercise hostile strings in a browser. Static source search cannot prove runtime reachability or browser parsing behavior.
- The app stores display preferences (currency, theme, reduced motion, watchlist, table settings and similar) in `localStorage`. The inspected persistence helper does not store portfolio/trade data there. Authenticated account fetches specify `cache: "no-store"` and the server responses also set `cache-control: no-store`.

## Security headers and browser boundaries

Both `server.js` and `worker.mjs` emit CSP with same-origin scripts and connections, `frame-ancestors 'none'`, `base-uri 'self'`, and `form-action 'self'`; they also set `X-Content-Type-Options: nosniff`, frame denial, no-referrer, and a restrictive Permissions Policy. Inline styles are allowed. The policy is statically confirmed in source, not sampled from a current deployment response.

## Offline behavior

`public/sw.js` pre-caches a generic offline page, its CSS, manifest and icon assets. It only uses cache-first for an explicit `SAFE_ASSETS` set and does not cache account data or arbitrary API requests. Failed navigation returns the generic offline page; app copy says account data requires a secure connection. A networked PWA test in this source suite checks cache boundaries and activation behavior, but P02 did not execute a real browser offline/online transition on this checkout.

## Accessibility and product experience

`public/index.html`, `public/js/app.js` and `charts.js` contain landmarks, labels, live regions, keyboard/dialog state, reduced-motion handling, privacy masking and accessible chart descriptions/data tables. Historical CI records document responsive Chromium/WebKit coverage. P02 attempted the existing five browser cases. Both engines failed to launch, so keyboard, contrast and layout assertions could not run. See the [accessibility review](ACCESSIBILITY_AND_PRIVACY_REVIEW.md). This is a source inventory, not an accessibility conformance claim.

## Assessment

The web layer has intentional escaping helpers, restrictive same-origin security headers, no-store account responses and a deliberately narrow offline shell. The broader sink inventory identified raw ticker interpolation that should be escaped, but the reviewed source did not establish an attacker-controlled route to those fields. No confirmed browser-exploitable injection issue was established. The DOM source tracing and accessibility audits remain incomplete, and production headers/offline behavior remain unverified.
