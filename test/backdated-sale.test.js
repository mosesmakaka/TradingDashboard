/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/backdated-sale.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { reconcile } = require("../scripts/mpesa-import.js");

test("a backdated sale preserves the inventory needed for a later recorded sale", () => {
  const portfolio = {
    trades: [
      { ticker: "ABC", side: "buy", date: "2026-10-01", qty: 10 },
      { ticker: "ABC", side: "sell", date: "2026-10-10", qty: 9 }
    ],
    mpesaImports: [{ id: "sale", amountMinor: 2000, date: "2026-10-05", reconciliation: { status: "pending" } }]
  };
  assert.throws(() => reconcile(portfolio, [{ action: "trade", id: "sale", ticker: "ABC", side: "sell", qty: 2, price: 10 }], { ABC: {} }), /greater than the shares held/);
  assert.equal(portfolio.trades.length, 2);
});

test("import removal refuses dependent stock and cash movements atomically", () => {
  const {deleteImports} = require("../scripts/mpesa-import");
  const portfolio = {account:{cash:10},trades:[
    {id:"import",ticker:"ABC",date:"2026-01-01",qty:3,side:"buy"},
    {id:"later",ticker:"ABC",date:"2026-01-02",qty:2,side:"sell"}
  ],mpesaImports:[{reconciliation:{status:"trade",tradeId:"import"}},{reconciliation:{status:"cash",appliedMinor:2000}}]};
  for (const condition of ["shares","cash"]) {
    if (condition === "cash") portfolio.trades.pop();
    const before = structuredClone(portfolio);
    assert.throws(()=>deleteImports(portfolio),{status:409});
    assert.deepEqual(portfolio,before);
  }
});
