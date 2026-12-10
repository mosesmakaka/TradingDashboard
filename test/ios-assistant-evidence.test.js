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
