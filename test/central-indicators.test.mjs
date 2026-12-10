/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-indicators.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import { collectIndicators, parseIndicators } from "../central-intelligence/indicators.mjs";
import { answerQuestion } from "../central-intelligence/questions.mjs";

const checkedAt = "2026-11-26T12:00:00Z";
function table(head, rows) {
  return "<table><tr><th>" + head + "</th></tr>" + rows.map(row =>
    "<tr>" + row.map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("") + "</table>";
}
function payload(date, usd, rate) {
  return table("Daily KES Exchange Rates", [["US DOLLAR", usd], ["Posted On: " + date]]) +
    table("Key Rates", [["Central Bank Rate", rate, date], ["Inflation Rate", "7.3%", "October,2026"],
      ["91-Day T-Bill", "8.7%", "30/11/2026"]]);
}
const fetchHTML = body => async () => new Response(body);

test("CBK readings require their matching table, strict numeric unit and valid source period", () => {
  const rows = parseIndicators(payload("26-11-2026", "130.06", "8.75%") +
    table("Key Rates", [["KESONIA","2.3%","31/02/2026"]]) +
    table("Indicative archive", [["US DOLLAR","200"]]), checkedAt);
  assert.deepEqual(rows.map(row => [row.id, row.date, row.value]), [
    ["USD","2026-11-26",130.06], ["cbr","2026-11-26",8.75], ["inflation","2026-10",7.3]]);
  assert.equal(parseIndicators(payload("27-11-2026","130 KES","8.75"), checkedAt).length, 1);
});

test("last distinct observed date drives changes, partial feeds and failure keep original periods", async () => {
  const first = await collectIndicators(null, fetchHTML(payload("25-11-2026","130","9.00%")), checkedAt);
  const next = await collectIndicators(first, fetchHTML(payload("26-11-2026","130.2","8.75%")), checkedAt);
  const revised = await collectIndicators(next, fetchHTML(payload("26-11-2026","130.4","8.75%")), checkedAt);
  assert.equal(revised.readings[0].change, .4);
  assert.equal(revised.readings[0].history.length, 2);
  assert.equal(revised.readings[1].change, -25);
  const partial = await collectIndicators(revised, fetchHTML(table("Key Rates",[["Central Bank Rate","9.5%","20/11/2026"]])),checkedAt);
  assert.ok(partial.readings.every(row => row.retained));
  assert.equal(partial.readings.find(row => row.id === "cbr").value, 8.75);
  const retained = await collectIndicators(revised, async () => { throw Error(); }, checkedAt);
  assert.equal(retained.status, "retained");
  const answer = answerQuestion({checkedAt,indicators:retained}, "What was the USD rate on 2026-11-25?");
  assert.match(answer.text, /130 KES per USD · 2026-11-25/);
  assert.equal(answer.citations[0].source, "Central Bank of Kenya");
  assert.equal(answerQuestion({checkedAt,indicators:retained}, "What was the USD rate in 2010?").status, "insufficient-evidence");
});

test("the second official CBK table supplies dated readings when the rates page fails", async () => {
  const fallback = await collectIndicators(null, async url => url.endsWith("/new-rates/") ? new Response("", {status: 503}) :
    new Response(payload("26-11-2026", "130.2", "8.75%")), checkedAt);
  assert.equal(fallback.status, "indexed");
  assert.equal(fallback.url, "https://www.centralbank.go.ke/monetary-policy/");
  assert.equal(fallback.readings[0].sourceURL, fallback.url);
});
