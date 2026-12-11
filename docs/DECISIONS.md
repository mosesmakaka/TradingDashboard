# TradingDashboard decisions

## 2026-11-18 — Interactive NSE companion

- Replaced the static dashboard entry point with a React and TypeScript app built by Vite. Apache ECharts provides interactive dated-price charts; existing Node and Worker APIs remain the data boundary.
- Added Overview, NSE Research, Holdings, and Records navigation with search, listing selection, date-range controls, quote provenance, and accessible data tables. The app only uses listings and dated quotes present in existing data sources; gaps remain visible.
- Kept passkey authentication, account isolation, D1 storage, API routes, and migrations unchanged. Node serves dist/site; Worker assets use the same directory. Node seed data still comes from public/data, while /data/ requests continue through protected handlers.
- Kept the no-trading boundary. No Safaricom APIs, paid market data, or push notifications were introduced.
- Used the user-provided visual direction and existing app behavior as the design reference. Figma is optional per the user; no Figma connection or design file was used.
- Tool: existing GitHub Codespace feature worktree codex/interactive-nse-companion. Verified with TypeScript typecheck, existing Node suite, Vite build, and Wrangler dry run. No migration or public API change was needed.
