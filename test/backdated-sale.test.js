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
