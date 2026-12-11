/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/ios-assistant-evidence.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

test("the iPhone adapter preserves dated source data for local evidence lookups", () => {
    const root = path.resolve(__dirname, "..");
    const context = vm.createContext({});
    for (const file of ["public/js/calc.js", "public/js/market-history.js", "ios/ZiidiAssist/DashboardAdapter.js"]) {
        vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
    }
    const portfolio = { account: { cash: 0 }, trades: [],
        orderBook: { ticker: "TEST", capturedAt: "2026-10-01", bids: [[10, 20]], offers: [] } };
    const prices = { snapshots: [], stocks: { TEST: { lo52: 8, hi52: 15,
        dividends: [{ ex: "2025-10-01", pay: "2025-10-20", amount: 2 }] } } };
    const { localEvidence } = JSON.parse(context.dashboardModel(JSON.stringify(portfolio), JSON.stringify(prices)));
    assert.equal(localEvidence.reference[0].hi52, 15);
    assert.deepEqual(localEvidence.depth[0], { ticker: "TEST", capturedAt: "2026-10-01", side: "bids", price: 10, qty: 20 });
    assert.equal(localEvidence.pastDividends[0].pay, "2025-10-20");
    assert.equal(localEvidence.dayChange.count, 0);
});

test("the iPhone dashboard adapter treats an extreme stored quote as unavailable instead of emitting null calculations", () => {
    const root = path.resolve(__dirname, "..");
    const context = vm.createContext({});
    for (const file of ["public/js/calc.js", "public/js/market-history.js", "ios/ZiidiAssist/DashboardAdapter.js"]) {
        vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
    }
    const portfolio = { account: { cash: 0 }, trades: [
        { id: "synthetic-buy", date: "2026-10-12", ticker: "AAA", side: "buy", qty: 1, price: 1, total: 1 }
    ] };
    const prices = { snapshots: [{ date: "2026-10-13", source: "synthetic", quotes: {
        AAA: { price: 1e308, asOf: "2026-10-13T10:30:00Z" }
    } }] };
    const model = JSON.parse(context.dashboardModel(JSON.stringify(portfolio), JSON.stringify(prices)));
    assert.equal(model.rows[0].estimated, true);
    assert.equal(model.rows[0].px, 1, "last recorded trade price remains visibly an estimate");
    assert.ok(Number.isFinite(model.summary.account));
    assert.ok(Number.isFinite(model.summary.plPct));
});

test("the iPhone central answer contract presents deterministic sourced fallbacks with citations", () => {
    const root = path.resolve(__dirname, "..");
    const api = fs.readFileSync(path.join(root, "ios/ZiidiAssist/CentralResearchAPI.swift"), "utf8");
    const panel = fs.readFileSync(path.join(root, "ios/ZiidiAssist/CentralResearchPanels.swift"), "utf8");
    const workerTest = fs.readFileSync(path.join(root, "test/central-feed.test.mjs"), "utf8");
    const answer = api.match(/struct Answer: Decodable \{([\s\S]*?)\n    \}\n\n    static func answer/);
    assert.ok(answer, "the production iPhone Answer decoder must remain present");
    assert.match(answer[1], /let status, text: String/);
    assert.match(answer[1], /let asOf: Date/);
    assert.match(answer[1], /let citations: \[Citation\]/);
    assert.match(panel, /Section\(result\.status == "ai-assisted" \? "AI-assisted analysis" : "Evidence summary"\)/);
    assert.match(panel, /if !result\.citations\.isEmpty \{\s*Section\("Sources"\)/);
    assert.match(panel, /if evidence\.url\.scheme == "https"/);
    assert.match(workerTest, /research answer falls back when model fails[\s\S]*?assert\.equal\(result\.status,"sourced"\)/);
});
