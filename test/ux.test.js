/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/ux.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const read = require("node:fs").readFileSync;
const path = require("node:path");
const { build } = require("../scripts/build-standalone");
const calc = require("../public/js/calc");
const insights = require("../public/js/insights");

const root = path.join(__dirname, "..");
const text = (file) => read(path.join(root, file), "utf8");

function tokenBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(escaped + "\\s*\\{([^}]*)\\}"));
  assert.ok(match, "expected color token block for " + selector);
  return Object.fromEntries([...match[1].matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map((item) => [item[1], item[2]]));
}

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}





test("holdings expose per-position quote provenance without inventing freshness", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const css = text("public/css/styles.css");
  assert.match(html, /Quote status shows whether each price matches the latest saved snapshot/);
  assert.match(app, /status-estimated[\s\S]*?last recorded trade price/);
  assert.match(app, /status-unknown[\s\S]*?Date unavailable/);
  assert.ok(app.includes("r.quoteDate !== m.asOf"), "older quote state compares the quote date with the latest snapshot");
  assert.match(app, /status-current[\s\S]*?Snapshot date/);
  assert.match(app, /Quote status/);
  assert.match(app, /data-label="Quote status"/);
  assert.match(app, /colspan="11"/);
  assert.ok(css.includes(".quote-status.status-current") || css.includes(".quote-status\\.status-current"));
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?data-label="Quote status"/);
});

test("M-Pesa reconciliation reveals trade fields only when needed and summarizes selected mappings", () => {
  const app = text("public/js/app.js");
  const css = text("public/css/styles.css");
  assert.match(app, /id="mpesaReviewSummary" aria-live="polite"/);
  assert.match(app, /data-mpesa-trade-only hidden/);
  assert.match(app, /cell\.hidden = action !== "trade"/);
  assert.match(app, /data-mpesa-trade-head hidden/);
  assert.match(app, /cell\.hidden = !showTradeColumns/);
  assert.match(app, /stateLabels\[stateName\] \|\| stateName/);
  assert.match(app, /invalidTrades/);
  assert.match(app, /button\.disabled = !consent \|\| !consent\.checked \|\| selected === 0 \|\| invalidTrades > 0/);
  assert.match(app, /Awaiting review/);
  assert.match(app, /Cash applied/);
  assert.match(app, /Trade recorded/);
  assert.match(app, /Ignored/);
  assert.match(css, /\.mpesa-review-summary/);
  assert.match(css, /\.mpesa-state-ignored/);
});

test("trade ledger supports ticker and side filters with view-specific totals", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const css = text("public/css/styles.css");
  assert.match(html, /id="ledgerSearch"/);
  assert.match(html, /id="ledgerSide"/);
  assert.match(html, /id="ledgerSummary" aria-live="polite"/);
  assert.match(html, /Export all trades CSV/);
  assert.match(app, /var allRows = m\.fees\.rows\.slice\(\)\.reverse\(\)/);
  assert.match(app, /r\.ticker\.toUpperCase\(\)\.indexOf\(query\) >= 0/);
  assert.match(app, /side === "all" \|\| r\.side === side/);
  assert.match(app, /filteredGross/);
  assert.match(app, /filteredFees/);
  assert.match(app, /"gross_kes", "fee_kes", "fee_percent", "total_paid_or_received_kes"/);
  assert.match(app, /model\.fees\.rows\.map/);
  assert.match(app, /No trades match these filters/);
  assert.match(app, /scope="col"/);
  assert.match(app, /\$\("#ledgerSearch"\)\.addEventListener\("input", renderRecords\)/);
  assert.match(app, /\$\("#ledgerSide"\)\.addEventListener\("change", renderRecords\)/);
  assert.match(css, /\.record-summary/);
});

test("risk scenarios explain assumptions and expose monthly values accessibly", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const css = text("public/css/styles.css");
  assert.match(html, /scenarioPathData/);
  assert.match(html, /End-point price change per stock over the full scenario period/);
  assert.match(html, /Cash stays unchanged/);
  assert.match(html, /prior-year dividend record/);
  assert.match(html, /not declared or guaranteed payments/);
  assert.match(html, /do not model volatility/);
  assert.match(app, /Monthly scenario values: share value plus dividends and total account value/);
  assert.match(app, /scope="colgroup"/);
  assert.match(app, /s\.account \? \(e\.account \/ s\.account - 1\) \* 100 : 0/);
  assert.match(app, /s\.cost \? \(e\.total \/ s\.cost - 1\) \* 100 : 0/);
  assert.match(css, /\.scenario-method/);
});

test("allocation exposes account and sector data tables with concentration guidance", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  for (const id of ["allocationData", "sectorData"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /View account allocation as a table/);
  assert.match(html, /View sector exposure as a table/);
  assert.match(html, /How to interpret these measures/);
  assert.match(html, /Cash is excluded from holdings concentration/);
  assert.match(app, /Account allocation by holding and cash/);
  assert.match(app, /Sector exposure as a share of total account value/);
  assert.match(app, /s\.account > 0 \? x\.value \/ s\.account \* 100 : 0/);
  assert.match(app, /effective positions, equivalent to this many equal-sized holdings/);
});

test("performance charts expose equivalent accessible data tables", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  for (const id of ["waterfallData", "plBarsData", "deployData"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /View contribution data as a table/);
  assert.match(html, /View stock performance as a table/);
  assert.match(html, /View contributions by date as a table/);
  assert.match(app, /Portfolio value change contributions/);
  assert.match(app, /Gain or loss by stock against recorded cost/);
  assert.match(app, /Cumulative amount paid for shares by date/);
  assert.match(app, /steps\.map\(function \(step\)/);
  assert.match(app, /rawSteps\.map\(function \(step\)/);
  assert.match(app, /rows\.slice\(\)\.sort\(function \(a, b\) \{ return b\.pl - a\.pl; \}\)/);
});

test("dashboard exposes device settings, watchlist, and keyboard navigation", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const tokens = text("public/css/design-tokens.css");
  assert.doesNotMatch(text("public/css/styles.css"), /period-control/);
  assert.match(html, /id="settingsDialog"/);
  assert.match(html, /id="themeMode"/);
  assert.match(html, /id="densityMode"/);
  assert.match(html, /id="colorblindMode"/);
  assert.match(html, /id="watchlist"/);
  assert.match(html, /class="workspace"/);
  assert.match(html, /<div class="brand-row">[\s\S]*class="control-group account-controls"/);
  assert.match(html, /class="sidebar"/);
  assert.match(html, /id="snapshotTime" role="status"/);
  assert.match(html, /id="refreshStatus" role="status"/);
  assert.match(html, /id="navMore"/);
  assert.match(html, /id="holdingSearch"/);
  assert.match(html, /id="holdingsOverview" aria-label="Holdings summary"/);
  assert.match(html, /id="holdingsMarketValue"/);
  assert.match(html, /id="holdingsCost"/);
  assert.match(html, /id="holdingsReturn"/);
  assert.match(html, /id="holdingsCoverage"/);
  assert.match(html, /id="clearHoldingSearch"/);
  assert.match(html, /aria-controls="holdTable"/);
  assert.match(html, /id="historyData"/);
  assert.match(html, /id="portfolioPulse"/);
  assert.match(html, /id="pulseReturnGauge"/);
  assert.match(html, /id="pulseExposureBar"/);
  assert.match(html, /id="pulseCoverageBar"/);
  assert.match(html, /id="pulseExit"/);
  assert.match(html, /<details class="secondary-metrics">/);
  assert.match(html, /id="moreNotes"/);
  assert.match(html, /id="snapshotProvenance"/);
  assert.doesNotMatch(html, /type="date" id="snap"/);
  assert.doesNotMatch(html, /id="latestSnapBtn"/);
  assert.match(html, /id="historyRangeControls" role="group" aria-label="Portfolio history range"/);
  assert.match(html, /What changed your portfolio value/);
  assert.doesNotMatch(html, /Where the loss comes from/);
  for (const range of ["1m", "3m", "6m", "1y", "all"]) {
    assert.match(html, new RegExp('data-history-range="' + range + '"'));
  }
  assert.doesNotMatch(html, /Custom prices|customPricesBtn|id="custom"/);
  assert.doesNotMatch(app, /state\.custom|customPricesBtn|renderCustomInputs|snap\.custom/);
  assert.match(html, /id="exportTrades"/);
  assert.match(app, /e\.metaKey \|\| e\.ctrlKey/);
  assert.match(app, /#navMore/);
  assert.match(app, /data-watch-add/);
  assert.match(app, /data-watch-remove/);
  assert.match(app, /No holdings are recorded yet/);
  assert.match(app, /holdingsCoverageNote/);
  assert.match(app, /Portfolio holdings with share quantity/);
  assert.match(app, /clearHoldingSearch/);
  assert.match(app, /No portfolio activity yet|No holdings yet/);
  assert.match(app, /createObjectURL\(new Blob/);
  assert.match(tokens, /--surface-1:/);
  const shared = text("public/css/product-shell.css");
  for (const page of ["public/index.html", "public/login.html", "public/manage.html"]) {
    assert.match(text(page), /product-shell\.css/);
  }
  assert.match(shared, /body>main/);
  assert.match(shared, /prefers-reduced-motion:reduce/);
  assert.match(shared, /forced-colors:active/);
  assert.match(shared, /\.tablewrap/);
  assert.match(tokens, /--brand:var\(--accent\)/);
  assert.match(tokens, /--gain:/);
  assert.match(tokens, /data-density="compact"/);
  assert.match(tokens, /data-colorblind="true"/);
  assert.match(tokens, /linear-gradient\(138deg/);
  assert.match(html, /fill="var\(--brand\)"/);
  assert.match(app, /Check range/);
  assert.match(app, /saved range conflicts with quote/);
  assert.match(app, /function latestSnapshot\(\)/);
  assert.match(app, /function formatSnapshotTime\(snapshot\)/);
  assert.match(app, /valueSeries\(P\.trades, marketSnapshotsByDate\(\)\)/);
  assert.match(app, /function marketSnapshotsByDate\(\) \{ return history\.snapshotsByDate\(D\.prices\.snapshots, demo \? undefined : isMarketSnapshot\); \}/);
  assert.match(app, /No API price snapshot has been saved yet/);
  assert.match(app, /1 complete API snapshot · /);
  assert.match(app, /history\.filterSeriesByRange\(allPts, state\.historyRange\)/);
  assert.match(app, /state\.historyRange/);
  assert.match(app, /function renderPulse\(\)/);
  assert.match(app, /classList\.toggle\("awaiting-history", !allPts\.length\)/);
  assert.match(app, /Reported market move/);
  assert.match(app, /Change per share, reported or derived from the quote/);
  assert.match(app, /See " \+ additional.length \+ " more/);
  assert.match(app, /Provider time<\/th>/);
  assert.match(app, /Latest available snapshot/);
  assert.match(html, /id="daily-comparison"/);
  assert.match(text("src/overview.jsx"), /Latest session/);
  assert.match(app, /setInterval\(checkForQuotes, 60000\)/);
});

test("mobile dashboard groups controls and provides an accessible animated glass dock", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const tokens = text("public/css/design-tokens.css");
  assert.match(html, /class="control-group snapshot-controls" role="group"/);
  assert.match(html, /class="control-group display-controls" role="group"/);
  assert.match(html, /class="control-group account-controls" role="group"/);
  assert.match(html, /id="refreshStatus" role="status" aria-live="polite"/);
  assert.match(html, /href="#summary" data-mobile="primary" aria-current="location"/);
  assert.match(app, /var snaps = marketSnapshotsByDate\(\)/);
  assert.match(app, /The market API did not return a quote/);
  assert.match(app, /No complete portfolio-value point is plotted/);
  assert.match(text("src/overview.jsx"), /estimated price for /);
  assert.match(app, /setAttribute\("aria-current", "location"\)/);
  assert.match(tokens, /@media\(max-width:900px\)[\s\S]*?\.sidebar\{[\s\S]*?position:fixed;[\s\S]*?background:var\(--glass-fill\);[\s\S]*?animation:dock-enter/);
  assert.match(tokens, /@supports \(\(backdrop-filter:blur\(1px\)\) or \(-webkit-backdrop-filter:blur\(1px\)\)\)/);
  assert.match(tokens, /@keyframes dock-enter/);
  assert.match(tokens, /@keyframes dock-icon-pop/);
  assert.match(app, /function initMotion\(\)/);
  assert.match(app, /motionObserver\.unobserve\(entry\.target\)/);
  assert.match(tokens, /@keyframes hero-halo/);
  assert.match(tokens, /@keyframes pulse-arrive/);
  assert.match(tokens, /prefers-reduced-transparency:reduce/);
  assert.match(tokens, /@media\(forced-colors:active\)/);
  assert.match(tokens, /linear-gradient\(135deg,var\(--glass-highlight\),transparent 42%\)/);
  assert.doesNotMatch(text("public/css/styles.css"), /\.pwa-status\{background:color-mix/);
  assert.match(tokens, /body\.motion-ready #app>\.reveal-section\.is-visible/);
  assert.match(tokens, /prefers-reduced-motion:reduce\)\{\.pulse-meter i,\.pulse-card\{transition:none\}\.hero-main::after\{animation:none\}/);
  assert.match(tokens, /\.brand-row\{display:flex/);
  assert.match(tokens, /\.bar-actions\{display:grid[^}]*border:1px solid var\(--rule\)/);
  assert.match(tokens, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?animation-duration:\.01ms!important/);
});

test("privacy shield, user motion controls, and command actions are wired", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  const styles = text("public/css/styles.css");
  const tokens = text("public/css/design-tokens.css");
  assert.match(html, /id="hideValuesBtn" aria-haspopup="dialog" aria-expanded="false"/);
  assert.match(html, /<dialog id="privacyDialog" class="privacy-screen"/);
  assert.match(html, /<option value="reduced">Reduced<\/option><option value="off">Off<\/option>/);
  assert.match(html, /id="calmMode"/);
  assert.match(html, /id="commandSearch"/);
  assert.match(html, /data-command-focus="holdingSearch"/);
  assert.match(html, /class="command-item" href="#mpesa">M-Pesa import/);
  assert.match(app, /document\.body\.classList\.add\("privacy-shield"\)/);
  assert.match(app, /motionPreference\.addEventListener\("change", motionPreferenceListener\)/);
  assert.match(app, /style\.transform = "scaleX\("/);
  assert.match(tokens, /--motion-fast:140ms/);
  assert.match(tokens, /:root\[data-motion="reduced"\]/);
  assert.match(tokens, /:root\[data-motion="off"\]/);
  assert.match(tokens, /body\[data-calm="true"\] \*::before/);
  assert.match(tokens, /\.pulse-meter i\{[^}]*transform:scaleX\(0\)[^}]*transition:transform/);
  assert.match(styles, /body\.privacy-shield>:not\(#privacyDialog\)/);
  assert.match(styles, /@media print\{[\s\S]*?body\.privacy-shield>:not\(#privacyDialog\)\{display:none!important\}/);
  assert.doesNotMatch(styles, /background-position:-200% 0|stroke-dashoffset:1;animation:chart-draw/);
});

test("shared light and dark palettes provide readable semantic colors", () => {
  const tokensCss = text("public/css/design-tokens.css");
  const light = tokenBlock(tokensCss, ":root");
  const dark = tokenBlock(tokensCss, ':root[data-theme="dark"]');
  const lightColorblind = tokenBlock(tokensCss, ':root[data-colorblind="true"]');
  const darkColorblind = tokenBlock(tokensCss, ':root[data-theme="dark"][data-colorblind="true"]');
  for (const [name, tokens] of [["light", light], ["dark", dark]]) {
    for (const [foreground, background] of [
      [tokens.ink, tokens.paper], [tokens.muted, tokens.surface], [tokens["on-accent"], tokens.blue],
      [tokens.red, tokens["red-bg"]], [tokens.gold, tokens["gold-bg"]], [tokens.blue, tokens.paper]
    ]) {
      assert.ok(contrastRatio(foreground, background) >= 4.5, name + " palette has a low-contrast semantic pair");
    }
    for (const [name, tokens] of [["light colorblind", lightColorblind], ["dark colorblind", darkColorblind]]) {
      for (const [foreground, background] of [
        [tokens.green, tokens["green-bg"]], [tokens.red, tokens["red-bg"]]
      ]) {
        assert.ok(contrastRatio(foreground, background) >= 4.5, name + " palette has a low-contrast status pair");
      }
    }
  }
  assert.match(tokensCss, /:root\[data-colorblind="true"\][\s\S]*?--hero-gain:#b4e4ff/);
  assert.match(tokensCss, /:root\[data-theme="dark"\]\[data-colorblind="true"\][\s\S]*?--hero-gain:#91c9ff/);
  assert.match(text("public/offline.html"), /\/css\/design-tokens\.css/);
  assert.match(text("public/js/app.js"), /dark \? "#0c131b" : "#f3f6f5"/);
});

test("empty account calculations remain finite and explicitly have no top holding", () => {
  const rows = calc.buildPositions([], {}).rows;
  const summary = calc.summarize(rows, 0);
  const concentration = calc.concentration(rows);
  const stress = calc.sensitivity(rows, 0, [-20, 0], [-10, 0]);
  assert.equal(concentration.top, null);
  assert.equal(concentration.effective, 0);
  assert.equal(summary.account, 0);
  assert.equal(stress.ticker, "");
  assert.ok(stress.cells.flat().every((cell) => Number.isFinite(cell.pct) && Number.isFinite(cell.delta)));
  const notes = insights.generate({ rows, trades: [], summary, conc: concentration, fees: calc.feeStats([]), months: 6, calendar: { upcoming: [], missed: [] }, watch: [] });
  assert.equal(notes[0].id, "empty-portfolio");
  assert.doesNotMatch(notes.map((note) => note.body).join(" "), /NaN|undefined/);
});

test("standalone build includes shared tokens and preserves the no-trading boundary", () => {
  const standalone = build();
  assert.match(standalone, /--surface-1:/);
  assert.match(standalone, /Watchlist and market reference/);
  assert.match(standalone, /stored snapshot/);
  assert.doesNotMatch(standalone, /Place order|Submit trade|Buy shares|Sell shares/i);
});


test("command dialog trigger exposes its controlled state to assistive technology", () => {
  const html = text("public/index.html");
  const app = text("public/js/app.js");
  assert.match(html, /id="navMore" aria-haspopup="dialog" aria-controls="commandDialog" aria-expanded="false"/);
  assert.match(html, /<dialog id="commandDialog"[^>]*aria-labelledby="commandTitle"/);
  assert.match(app, /function openCommandDialog\(\)/);
  assert.match(app, /\$\("#navMore"\)\.setAttribute\("aria-expanded", "true"\)/);
  assert.match(app, /\$\("#commandDialog"\)\.addEventListener\("close"/);
  assert.match(app, /\$\("#navMore"\)\.setAttribute\("aria-expanded", "false"\)/);
  assert.match(app, /\$\("#navMore"\)\.addEventListener\("click", openCommandDialog\)/);
  assert.match(app, /e\.preventDefault\(\);\s*openCommandDialog\(\)/);
});


test("dashboard uses the full responsive Ziidi Assist redesign across entry points", () => {
  const html = text("public/index.html");
  const css = text("public/css/dashboard-redesign.css");
  const login = text("public/login.html");
  const manage = text("public/manage.html");
  const authCss = text("public/css/auth-redesign.css");

  assert.ok(html.includes("dashboard-redesign.css?v="));
  assert.ok(html.includes('class="sidebar-brand"'));
  assert.ok(html.includes('class="page-intro"'));
  assert.ok(css.includes(".sidebar{") && css.includes("position:fixed"));
  assert.ok(css.includes(".hero-main{") && css.includes(".hero-chart{"));
  assert.ok(css.includes("@media(max-width:900px)") && css.includes("inset:auto 0 0"));
  assert.ok(css.includes(".appbar .brand-row{display:contents}"));
  assert.ok(css.includes("prefers-color-scheme:dark"));
  assert.ok(login.includes("auth-redesign.css?v="));
  assert.ok(manage.includes("auth-redesign.css?v="));
  assert.ok(authCss.includes(".brand img{width:44px;height:44px"));
});


test("every dashboard script parses before the loading screen is dismissed", () => {
  const { Script } = require("node:vm");
  const sources = [...text("public/index.html").matchAll(/<script src="(js\/[^"]+)"><\/script>/g)];
  assert.ok(sources.length > 0);
  for (const [, source] of sources) {
    assert.doesNotThrow(() => new Script(text("public/" + source), { filename: source }));
  }
});

test("the offline product demo embeds only the synthetic portfolio", () => {
  const html = build({ demo: true });
  assert.match(html, /<body data-demo="true">/);
  assert.match(html, /<h1>Sample portfolio<\/h1>/);
  const inline = html.match(/<script type="application\/json" id="inline-data">([\s\S]*?)<\/script>/);
  const data = JSON.parse(inline[1]);
  assert.deepEqual(data.portfolio, require("../ios/ZiidiAssist/SamplePortfolio.json"));
  assert.deepEqual(data.prices, require("../ios/ZiidiAssist/SamplePrices.json"));
  assert.ok(data.prices.snapshots.every(snapshot => snapshot.source === "Synthetic demonstration quotes"));
  assert.doesNotMatch(html, /<link rel="manifest"/);
});
