# Ziidi Assist design system

The interface uses the existing HTML, CSS, and vanilla JavaScript stack. This keeps the private dashboard's bundle and dependency surface small; no component framework, icon dependency, external font, or chart package is introduced.

## Tokens

`public/css/design-tokens.css` is the shared semantic token layer. It is loaded after the dashboard's legacy palette and by the sign-in/account-management pages so semantic colors and shape/spacing aliases are shared.

| Purpose | Tokens |
| --- | --- |
| Semantic status and brand | `--gain`, `--loss`, `--neutral`, `--accent`, `--brand`, `--warning` |
| Layered surfaces and content | `--surface-1` through `--surface-4`, `--border-subtle`, `--text-primary`, `--text-secondary`, `--text-tertiary` |
| Spacing | `--space-1`, `--space-2`, `--space-3`, `--space-4`, `--space-6`, `--space-8` |
| Shape | `--radius-control`, `--radius-card` |
| Motion | `--motion-fast`, `--motion-medium`, `--motion-slow`, `--motion-halo`, `--ease-standard` |

These aliases map to a cool, paper-and-ink light palette and a deep blue-charcoal dark palette. The brand/action accent is blue and the logo uses that accent; green is reserved for positive portfolio values, while red denotes losses and amber marks caution. Theme mode follows the device by default and can be overridden in Display settings. A blue/orange colorblind-friendly status palette is also available. Gain/loss values retain signed text and therefore do not rely on color alone. Color is used to clarify the data, not to manufacture urgency or encourage trades.

## Type and numeric presentation

The UI uses its existing local system-font stack and tabular numerals (`.num`). No remote font is loaded. Account summaries and converted values use the user's selected display currency; exchange prices, average cost, trade ledger values, and fee records are denominated in KSh and labeled accordingly.

## Interaction patterns

- **Controls:** native form elements with visible focus rings; preferences are saved in the current browser/device.
- **Navigation:** a grouped, persistent section rail on wide screens; a compact anchored strip on tablets; and four primary destinations plus a searchable "More" sheet on phones. Floating navigation uses a restrained CSS glass-like approximation (translucent surface, border highlight, backdrop blur and saturation), not Apple's native refraction APIs; portfolio cards and data visualizations stay opaque. It falls back to solid surfaces when blur is unsupported or reduced transparency is requested. Ctrl/Cmd+K opens the same section palette; `/` focuses the holdings filter when focus is not already in a text control.
- **Data states:** an initial skeleton appears while private account data loads; snapshot and quote dates remain visible; unavailable quotes are shown as `n/a`.
- **Quote handling:** the latest provider snapshot is the only selectable valuation source. Missing quotes fall back to last recorded trade prices marked as estimates; users cannot enter manual overrides.
- **Tables:** holdings can be filtered and sorted; the portfolio value-history chart has an adjacent table alternative.
- **Records:** trade-ledger CSV export is an explicit user-initiated local download; it does not transmit data to a service.
- **Charts:** current SVG chart builders remain in place. Chart marks have keyboard focus and labels. History defaults to All and can be viewed over 1M/3M/6M/1Y; these controls filter the view only. Snapshot history is not interpolated into invented daily data.
- **Motion:** chart entry and skeleton loading use opacity/transform only. Shared duration/easing tokens drive decorative motion; system preference follows OS changes, Reduced is near-instant, and Off disables animation/transition. Calm mode also removes decorative motion and emphasis without changing data.
- **Privacy:** Hide values opens a temporary full-screen native dialog; the underlying dashboard is hidden, including when printing, and no preference or financial data is changed.
- **Command actions:** the searchable More/Ctrl+K palette links directly to dashboard sections and can focus the holdings or market-reference search fields.
- **Color:** `public/css/design-tokens.css` is the shared source for dashboard, auth, and offline colors. The brand aliases the blue accent; green remains a financial gain/status color. Light and dark surfaces have explicit semantic text/status colors; theme-color metadata, install surfaces, and brand marks follow the same palette.
- **Density:** Comfortable and Compact modes adjust spacing only; the numbers and available information remain the same.
- **Private account actions:** account sign-in, M-Pesa reconciliation, and passkey management retain their existing confirmation and privacy boundaries. Ziidi Assist is not an order-entry product.
- **Visual hierarchy:** the account bar anchors a persistent navigation rail and a spacious main canvas. The portfolio total is the focal point, supported by a high-contrast blue-accent summary card, a softly layered history panel, and compact KPI tiles. Decorative gradients and chart animation never carry financial meaning.
- **Reference integrity:** a selected quote outside its saved 52-week range is flagged instead of being clipped to a misleading 0–100% position.

## Component review inventory

There is no Storybook or component runtime in the repository. The native UI elements can be reviewed in the app at `public/index.html`: app bar and freshness chip, section navigation, portfolio hero/KPIs, SVG charts, analyst-note cards, sortable/filterable holdings, watchlist/reference table, scenario controls, record tables, M-Pesa review flow, display-settings dialog, and keyboard section palette. `docs/UX_AUDIT.md` records their current limitations.

## Known gaps

The tokens are an additive compatibility layer; existing CSS still contains legacy literal palette values and some page-specific inline styles. Login and manage pages share the token layer, but retain page-specific form layouts rather than shared components. Only the headline history chart currently has a complete table alternative. There is no browser visual-regression or Storybook harness. Do not treat this inventory as WCAG certification.

## Native iPhone

The preceding web tokens apply to the browser client. On iPhone, DashboardHome owns navigation and account controls. TodayWorkspace uses a serif Ziidi masthead, original Nairobi skyline art and a dark Market Pulse surface. The watchlist ranks observations and shows signed movements alongside dates. Text labels and tabular numbers carry the financial meaning.

Use dynamic system text styles, system control hit areas and flexible vertical layouts when horizontal metrics cannot fit. Use native glass on interactive controls and keep chart labels over legible surfaces. Check Reduce Motion, Reduce Transparency, Dynamic Type and VoiceOver on device. Confirm that privacy masking suppresses the accessibility value as well as the visible amount. The four proposed appearance environments require implementation and verification across all destinations.

Platform references are [Apple’s Liquid Glass guide](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views) and [WidgetFamily](https://developer.apple.com/documentation/widgetkit/widgetfamily).

### Renaissance · Nairobi Atlas

Use AtlasDesign’s 18-point insets, 20-point section rhythm, semantic serif headings and tabular financial figures. Warm paper and deep blue-green ink establish the editorial layer. Use the static IntelligencePrism for research entry points. The prism is decorative and hidden from VoiceOver. Navigation and pin controls use system Liquid Glass. Content and figures use opaque surfaces.

Numeric and quote-selection transitions use 220 ms ease-in-out and stop under Reduce Motion. Charts retain their actual observations and dates. Allocation selection reveals the exact share of account equity, with a disclosure list as an alternative. No looping effect or custom haptic is required for these controls.

The Document Desk card and list are editorial, translucent and read-only. Published dates, citations, units and denominators are visible and loud. `financialPrivacyMasked` applies to numeric facts, totals and comparison values. Status is never conveyed by colour alone, and sample/missing/estimated/stale labels are explicit.

### Client-growth entry experience

The first-run screen uses a Nairobi Market Edition editorial hero, then presents three clear investor goals as full-width selectable rows. The persistent goal choice controls the next action: a private local portfolio, company discovery in Market, or a clearly synthetic sample in Today. A single prominent action and an explicit sign-in option keep the choice hierarchy understandable. The hero contains no financial values or remote imagery. Selection uses a short animation, system text and explicit selected/accessibility states. The Market Pulse share card uses the brand's deep ink/teal surfaces and champagne action accent; its spoken hint states that account data is excluded.

Today uses a solid canvas, an editorial photo, up to three attributed publisher images, and Portfolio first, Market first and Compact layouts. The portfolio hero tilts during a press and respects Reduce Motion. Listings use bundled issuer marks for Absa Kenya, KCB Group, KenGen and Kenya Power. Other listings use ticker tiles. Company disclosures show source links, the last index date and availability.

Central Intelligence pairs each research section with a Metal mesh. Market shows a faceted prism, Disclosures shows overlapping cards, and Sources shows stacked layers. A horizontal drag and labeled rotation buttons change the view angle. Reduce Motion keeps the scene static and all research controls available. A Canvas illustration appears when the GPU pipeline is unavailable. Colors and geometry carry no financial meaning. Dated counts, readable links and source status carry the evidence.

Company and listing surfaces use research API artwork when present and retain their local artwork fallbacks. Briefing points link to cited sources. Deal cards identify publisher headlines or issuer index entries so readers can inspect the underlying evidence.

NSE listing marks use aspect-fit company artwork from the Central Intelligence logo catalog. The existing listing tile provides padding for wide wordmarks and uses its bundled mark or ticker when the image is unavailable.

Central Intelligence keeps the Market, Events, Disclosures and Sources sections in a native segmented control. Company research opens on scoped events and omits the market-wide segment. Event rows expand to show publisher or issuer evidence with collection dates and source status. The search sheet separates query entry from paged results. Empty, unavailable and retained results use distinct text.

The Events section opens the research desk with a watchlist toggle and expandable follow-ups. A follow-up shows its current state and the source links. Scenarios name supporting and weakening evidence in parallel rows. The archive and alert inbox use native lists. Remote research notifications have their own opt-in in Trading Monitor and open ticker-scoped events.

## Embedded research

Today and Market show a What to watch section. Company pages show Company developments. Feed card kinds, evidence quality and available artwork control the layout. The dedicated research screen and decorative Metal scenes were removed. Source dates remain visible.

The market assistant labels AI-assisted answers and sourced answers separately. It shows the edition timestamp and links to the evidence. Company pages set the company scope, and privacy mode pauses research requests.

Today, Portfolio and Records render private insights alongside existing data. The views omit those contents in privacy mode. The research sheet shows a single evidence result, source type, source date basis and retention status. It keeps no conversation history and offers a direct link to each citation. `InlineMarketResearch` dynamically pairs `/v1/feed` with `/v1/analysis` (market narrative, interactive sector pulse chips, active stock corroboration rows) and `/v1/analysis/{ticker}` (corroboration badge, thesis summary, extracted fact chips, and `TraderAnalysisSheet` with drivers, key facts, and watch-next checks).

## Visual market research lab

Research Lab shows price breadth, evidence activity and selectable CBK readings with source periods. Evidence links and chart labels support inspection. Native Swift Charts supplies the financial graphics.

## Mobile research delivery and layout

Today groups share movements, the watchlist and their research in Market first. Portfolio first keeps account insights beside valuation. Connected traders can switch directly between the Research Lab overview and analysis tools. Recent follow-ups open their underlying source records.

## Research Lab shell and document evidence

`ResearchLabShell` uses native `ScrollView`, `LazyHStack`, `LazyVGrid`, `.searchable`, dynamic system text, semantic `ZiidiStyle` colors, and no custom motion. Hero uses serif title + NairobiBlueHour artwork + champagne accent + ink/teal; artwork is hidden from VoiceOver. `ResearchEditionCard`, `FeaturedCarousel`, and `ResearchLibraryGrid` are additive. Library uses two columns; status is text + SF Symbol, never color alone; chevrons and icons are decorative. Existing `ResearchLab` is retained as one node. `DocumentDeskStore` evidence is not replaced. Search exposes source, snippet, published/period, authority, license, status, unit/currency/denominator. Financial privacy mode hides content and accessibility values. VoiceOver labels repeat explicit missing/sample/estimated/stale/curated state; no urgency, trade, celebration, pulsing, or invented data. Reduce Motion, Reduce Transparency, Dynamic Type, VoiceOver, and dark/light need on-device review.

## Agent 5 privacy/scaffolding note (2026-11-27; additive)

`financialPrivacyMasked` masks visible value AND VoiceOver under `privacyMode` (`.redacted(reason:.placeholder)` + `.accessibilityLabel("Hidden in privacy mode")`, `ios/ZiidiAssist/DesignSystem.swift`); applied to Document Desk numeric facts/totals/comparisons; status never colour-only; sample/missing/estimated/stale explicit. Physical VoiceOver acceptance remains open. Agent 5 shared test scaffolding is additive under `test/fixtures`, `test/mocks`, `scripts/verify-*`; no new UI.
