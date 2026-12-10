/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/portfolio-assistant.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import { portfolioEvidence, generateAnswer, MODEL } from "../scripts/portfolio-assistant.mjs";

test("inference uses dated portfolio arithmetic and excludes private record fields", async () => {
  const trades = [{date:"2026-02-01", side:"buy", ticker:"ABC", qty:2, price:10, total:21, ref:"private-reference"}];
  const portfolio = { account:{name:"private-owner", cash:10}, trades, unreconciled:[] };
  const dates = ["2026-02-01", "2026-02-02"];
  const prices = { snapshots: dates.map((date,i) => ({date, quotes:{ABC:{price:10+i, asOf:date}}})) };
  const evidence = portfolioEvidence(portfolio, prices, "What if ABC drops?");
  assert.equal(evidence.accountValue, 32);
  assert.equal(evidence.recordedTradeFees, 1);
  assert.equal(evidence.holdingsHistory.at(-1).changeSincePreviousSnapshot, 2);
  const binding = { async run(model, options) {
    assert.equal(model, MODEL);
    assert.doesNotMatch(JSON.stringify(options), /private-/);
    assert.equal(JSON.parse(options.messages[1].content).question, "What if ABC drops?");
    return {response:"Model-generated response"};
  } };
  assert.equal(await generateAnswer(binding, "What if ABC drops?", evidence), "Model-generated response");
});
test("quota exhaustion and empty model output remain visible errors", async () => {
  await assert.rejects(generateAnswer({run:async()=>{throw new Error("daily neuron limit");}}, "why", {}), {status:429});
  await assert.rejects(generateAnswer({run:async()=>({response:""})}, "why", {}), {status:502});
});
