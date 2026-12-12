/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/market-refresh-contract.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const assert = require("node:assert/strict");
const test = require("node:test");
const { isValidPayload, parseRefreshResponse } = require("../public/js/market-refresh.js");

function validPayload() {
  return {
    prices: {
      stocks: { AAA: { name: "Synthetic issuer" } },
      snapshots: [{ date: "2026-12-12", quotes: { AAA: { price: 12.5 } } }]
    },
    report: { cachedAt: "2026-12-12T10:00:00.000Z" }
  };
}

test("market refresh payload accepts the response structure returned by the API", () => {
  assert.equal(isValidPayload(validPayload()), true);
});

test("market refresh payload tolerates older snapshots without quotes", () => {
  const withOlderEmptySnapshot = validPayload();
  withOlderEmptySnapshot.prices.snapshots.unshift({
    date: "2026-12-11", source: "Legacy account snapshot", quotes: {}
  });
  assert.equal(isValidPayload(withOlderEmptySnapshot), true);
  withOlderEmptySnapshot.prices.snapshots = [withOlderEmptySnapshot.prices.snapshots[0]];
  assert.equal(isValidPayload(withOlderEmptySnapshot), false, "empty history is not a successful quote refresh");
});

test("market refresh payload tolerates the newer account-initialization placeholder", () => {
  const withPlaceholder = validPayload();
  withPlaceholder.prices.snapshots.push({
    date: "2026-12-13", label: "No account prices yet", source: "Shared market reference data", quotes: {}
  });
  assert.equal(isValidPayload(withPlaceholder), true);

  withPlaceholder.prices.snapshots[1] = { date: "2026-12-13", source: "Unexpected empty snapshot", quotes: {} };
  assert.equal(isValidPayload(withPlaceholder), false, "an unknown newest empty snapshot is invalid");
});

test("market refresh payload rejects missing or empty price collections", () => {
  assert.equal(isValidPayload(null), false);
  assert.equal(isValidPayload({ prices: null, report: validPayload().report }), false);
  assert.equal(isValidPayload({ prices: { snapshots: [] }, report: validPayload().report }), false);
  const emptyHistory = validPayload();
  emptyHistory.prices.snapshots = [];
  assert.equal(isValidPayload(emptyHistory), false);
});

test("market refresh payload rejects malformed snapshot records and dates", () => {
  const missingQuotes = validPayload();
  delete missingQuotes.prices.snapshots[0].quotes;
  assert.equal(isValidPayload(missingQuotes), false);
  for (const date of ["", "2026-02-30", "2026-1-2"]) {
    const invalidDate = validPayload();
    invalidDate.prices.snapshots[0].date = date;
    assert.equal(isValidPayload(invalidDate), false, date);
  }
});

test("market refresh payload rejects empty or invalid quote maps", () => {
  const emptyQuotes = validPayload();
  emptyQuotes.prices.snapshots[0].quotes = {};
  assert.equal(isValidPayload(emptyQuotes), false);
  for (const price of [0, -1, Infinity, 100000001, "12.5"]) {
    const invalidQuote = validPayload();
    invalidQuote.prices.snapshots[0].quotes.AAA.price = price;
    assert.equal(isValidPayload(invalidQuote), false, String(price));
  }
});

test("market refresh payload requires a parseable cache timestamp", () => {
  for (const cachedAt of [undefined, null, "not-a-date"]) {
    const invalidReport = validPayload();
    invalidReport.report.cachedAt = cachedAt;
    assert.equal(isValidPayload(invalidReport), false, String(cachedAt));
  }
});

test("refresh response parser returns prices only after validating the complete successful response", async () => {
  const data = validPayload();
  const response = { status: 200, redirected: false, ok: true, json: async () => data };
  assert.equal(await parseRefreshResponse(response), data);
});

test("refresh response parser rejects invalid responses before exposing replacement prices", async () => {
  const previous = validPayload().prices;
  const invalidResponses = [
    { status: 503, redirected: false, ok: false, json: async () => ({ error: "Unavailable" }) },
    { status: 200, redirected: false, ok: true, json: async () => ({ prices: null }) },
    { status: 302, redirected: true, ok: true, json: async () => validPayload() }
  ];
  for (const response of invalidResponses) {
    await assert.rejects(parseRefreshResponse(response));
    assert.deepEqual(previous, validPayload().prices);
  }
});
