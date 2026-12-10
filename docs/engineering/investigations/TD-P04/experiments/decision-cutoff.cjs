/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P04/experiments/decision-cutoff.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const assert = require("node:assert/strict");
const cutoff = Date.parse("2026-10-13T10:00:00Z");
const before = "2026-10-13T09:00:00Z";
const after = "2026-10-13T11:00:00Z";
const onCutoff = "2026-10-13T13:00:00+03:00";

const items = [
  { id: "original-filing", published: before, available: before },
  { id: "revised-filing", published: before, available: after },
  { id: "unverified-availability", published: before, available: null },
  { id: "later-quote", published: before, available: after },
  { id: "boundary-quote", published: before, available: onCutoff },
  { id: "future-release", published: after, available: after }
];

const oracle = ["original-filing", "boundary-quote"];
function parseTime(value) {
  return typeof value === "string" && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
}
const baseline = records => records.filter(row => parseTime(row.published) <= cutoff);
const availabilityGate = (records, at = cutoff) => records.filter(row =>
  parseTime(row.published) <= at && parseTime(row.available) <= at
);
const ids = rows => rows.map(row => row.id);
assert.deepEqual(ids(availabilityGate(items)), oracle);
const falseAdmissions = ids(baseline(items)).filter(id => !oracle.includes(id));
assert.deepEqual(falseAdmissions, ["revised-filing", "unverified-availability", "later-quote"]);

const complete = items.filter(row => oracle.includes(row.id) || row.id === "future-release");
assert.deepEqual(ids(baseline(complete)), ids(availabilityGate(complete)));
const unavailable = items.map(row => ({ ...row, available: null }));
assert.deepEqual(ids(availabilityGate(unavailable)), []);
assert.deepEqual(ids(availabilityGate(items.slice().reverse())).sort(), oracle.slice().sort());
const justBeforeArrival = Date.parse(after) - 1;
assert.deepEqual(ids(availabilityGate(items, justBeforeArrival)), oracle);
assert.deepEqual(ids(availabilityGate(items, Date.parse(after))),
  ["original-filing", "revised-filing", "later-quote", "boundary-quote", "future-release"]
);

console.log(JSON.stringify({
  fixtureRows: items.length,
  baselineAdmissions: baseline(items).length,
  baselineFalseAdmissions: falseAdmissions,
  gateAdmissions: ids(availabilityGate(items)),
  completeMetadataControl: "same result",
  missingMetadataControl: "no admissions"
}));
