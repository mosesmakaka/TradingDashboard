# Project Renaissance design review

Open [the nine-screen study](concepts.html) locally. Figures and instruments in the study are synthetic. The compositions are design studies with the same three tasks and deliberately different information hierarchies.

| Direction | Interaction and material | Financial use and tradeoffs |
| --- | --- | --- |
| Nairobi Atlas | Editorial serif, enamel paper and deep teal. A skyline frames current equity. Native tabs anchor the workspace and the prism marks contextual research. A short numeric transition acknowledges an updated valuation. | Dates, quotes and comparisons remain in system type. A prioritized home and exact-value disclosure favor readability and large text. Existing assets and native components keep the rendering cost and maintenance modest. |
| Exchange Desk | Steel blue, aligned monospace, compact rows and search-led navigation. Minimal decorative motion. | Fast lookup and high density for repeat users. Dense rows and repeated labels weaken orientation for a first portfolio and need a separate large-text layout. Feasible as an optional density mode. |
| Capital Observatory | Violet fields, concentric geometry and asset-centered navigation. Directional motion would show selection and spatial relationships. | Distinctive for allocation exploration. An orbital position can be mistaken for magnitude or ranking, and accessible navigation needs an exact-value equivalent. Retain sector selection as a contained experiment. |

## Research and selection

Apple’s visual hierarchy guidance puts the primary information early in reading order. Use a compact edition masthead and bring the account figure up within the artwork. Its material guidance supports keeping content surfaces legible and using native glass for controls. Apply this to tab bars and pin actions. These are established platform patterns. [Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Apple materials](https://developer.apple.com/design/human-interface-guidelines/materials) · [Adopting Liquid Glass](https://developer.apple.com/documentation/TechnologyOverviews/adopting-liquid-glass)

Chart marks and a readable alternative solve different tasks. Scrubbing locates a point quickly. An observation disclosure makes the date and number directly available to VoiceOver and people who prefer a list. [Apple chart accessibility](https://developer.apple.com/videos/play/wwdc2021/10122/)

Apple Stocks confirms a familiar progression from search or watchlist to a chart, exact prices and related news. TradingView makes the axis choice explicit when comparing instruments. In Ziidi, keep the single-security preview in KES and make deeper comparison a separate action. Stripe’s distinction between quick activity and formal reconciliation supports keeping account charts separate from the historical ledger and statements. [Apple Stocks](https://support.apple.com/guide/iphone/check-stocks-iph1ac0b1bc/ios) · [TradingView comparison](https://www.tradingview.com/support/solutions/43000543053-compare-see-how-symbols-perform-side-by-side/) · [Stripe reporting](https://support.stripe.com/questions/stripe-reports)

Select Nairobi Atlas. It provides a distinctive local setting while retaining familiar navigation and exact data. Borrow the Exchange Desk’s compact quote labels and the Observatory’s tap-to-select allocation. The prism, edition naming and sectional rhythm are original design hypotheses. They have yet to be evaluated with traders.

## Verification gate

Use the brief’s weighting for hierarchy, clarity, platform fit, originality, interaction, financial readability, consistency, accessibility, performance and assets. Withhold a total where runtime evidence is absent. Verify large type, VoiceOver, reduced motion and transparency, offline news, real quote coverage, active account switching and physical-device responsiveness before granting release acceptance.
