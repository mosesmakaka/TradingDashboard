/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/research.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {handle,prefix} = require("../scripts/research");
const {sessions} = require("../scripts/research/market.js");
const portfolio = {account:{cash:120, currency:"KES"}, trades:[{ticker:"AAA",qty:3,price:10,total:33,date:"2026-01-01"}],
  orderBook:{ticker:"AAA",capturedAt:"fixture",offers:[[14,4],[12,1]],bids:[[10,3],[11,1]]}};
const prices = {snapshots:[10,12,9,10,11,13].map((price,i) => ({date:"2026-01-0"+(i+1),source:"fixture",quotes:{AAA:{price},BBB:{price:price*2}}}))};
function request(tool,input={}, options={}) {
  return handle({path:prefix+"/"+tool, method:"POST",trusted:true,readBody:()=>input,load:()=>({portfolio,prices}),...options});
}
const ticker="AAA", benchmark="BBB", periods=5;
const cases = [
  ["breadth",{}, r=>assert.equal(r.advances,2)],
  ["movers",{}, r=>assert.deepEqual(r.rows.map(x=>x.ticker),["AAA","BBB"])],
  ["momentum",{ticker,periods}, r=>assert.ok(Math.abs(r.changePct-30)<1e-9)],
  ["drawdown",{ticker,periods}, r=>assert.equal(r.maxDrawdownPct,25)],
  ["breakout",{ticker,periods},r=>assert.equal(r.signal,"above")],
  ["relative-strength",{ticker,benchmark,periods},r=>assert.equal(r.excessPercentagePoints,0)],
  ["correlation",{ticker,benchmark,periods},r=>assert.equal(r.correlation,1)],
  ["concentration",{},r=>assert.equal(r.effectiveHoldings,1)],
  ["stress",{ticker,shockPct:-20},r=>assert.equal(r.stressedEquity,151.2)],
  ["exit-targets",{feePct:0,returnPct:10},r=>assert.ok(Math.abs(r.rows[0].targetPrice-12.1)<1e-9)],
  ["allocation-drift",{ticker,targetPct:50},r=>assert.equal(r.wholeShareGap,3)],
  ["position-size",{entry:10,stop:9,riskBudget:4,feePct:1},r=>assert.deepEqual([r.shares,r.entryCost],[3,30.3])],
  ["reward-risk",{entry:10,stop:9,target:13,feePct:0},r=>assert.equal(r.rewardRisk,3)],
  ["book-fill",{ticker,side:"buy",quantity:7},r=>assert.deepEqual([r.filled,r.remaining,r.gross],[5,2,68])],
  ["order-preview",{ticker,side:"sell",quantity:4,price:10,feePct:2},r=>assert.deepEqual([r.cashAfter,r.inventoryAvailable],[159.2,false])]
];
for (const [tool,input,check] of cases) test(tool,async()=>check((await request(tool,input)).result));
test("book-fill rejects overflowing and nonrepresentable gross totals",async()=>{
  for (const levels of [
    [[1e308,2]],
    [[5e13,1],[5e13,1]]
  ]) {
    const isolatedPortfolio={...portfolio,orderBook:{ticker,capturedAt:"synthetic",offers:levels,bids:[]}};
    const result=(await request("book-fill",{ticker,side:"buy",quantity:2},{
      load:()=>({portfolio:isolatedPortfolio,prices})
    })).result;
    assert.deepEqual(result,{status:"numeric_out_of_range"});
    assert.doesNotMatch(JSON.stringify(result),/"(?:gross|averagePrice|filled|fills)"/);
  }
});
test("concentration, stress, and allocation reject finite quotes outside safe currency range",async()=>{
  const extremePortfolio={account:{cash:0,currency:"KES"},trades:[
    {id:"extreme-buy",ticker:"AAA",side:"buy",qty:1,price:1,total:1,date:"2026-01-01"}
  ]};
  const extremePrices={stocks:{AAA:{name:"Synthetic issuer"}},snapshots:[{
    date:"2026-01-06",source:"synthetic-extreme",quotes:{AAA:{price:1e308,source:"synthetic-extreme"}}
  }]};
  for (const [tool,input] of [
    ["concentration",{}],
    ["stress",{shockPct:20}],
    ["allocation-drift",{ticker:"AAA",targetPct:50}]
  ]) {
    const result=(await request(tool,input,{load:()=>({portfolio:extremePortfolio,prices:extremePrices})})).result;
    assert.deepEqual(result,{status:"numeric_out_of_range"},tool);
    assert.doesNotMatch(JSON.stringify(result),/:null/);
  }
});
test("position sizing rejects an unsafe whole-share risk limit",async()=>{
  const extremePortfolio={account:{cash:1000,currency:"KES"},trades:[]};
  const input={entry:0.00010000000000000002,stop:0.0001,riskBudget:1e12,feePct:0};
  const result=(await request("position-size",input,{load:()=>({portfolio:extremePortfolio,prices})})).result;
  assert.deepEqual(result,{status:"numeric_out_of_range"});
});
test("catalog and validation run before tenant reads",async()=>{
  const load=()=>assert.fail("unexpected tenant read");
  assert.equal((await handle({path:prefix,method:"GET",load})).tools.length,cases.length);
  for (const [tool,input,options,status] of [
    ["momentum",{ticker,periods:1.2},{},400],["breadth",{}, {trusted:false},403],
    ["drawdown",{}, {method:"GET"},405],["constructor",{}, {},404],["stress",{userId:"other"}, {},400]
  ]) await assert.rejects(request(tool,input,{load,...options}),{status});
});
test("stale quotes and short histories produce explicit gaps",async()=>{
  const snapshots=structuredClone(prices.snapshots);
  snapshots.at(-1).quotes.AAA.asOf="2026-01-05";
  const load=()=>({portfolio,prices:{snapshots}});
  assert.deepEqual((await request("concentration",{},{load})).result,{status:"missing_valuation",missing:["AAA"]});
  assert.equal((await request("drawdown",{ticker,periods},{load})).result.status,"missing_quotes");
  assert.equal((await request("momentum",{ticker,periods:6},{load})).result.status,"insufficient_history");
});
test("market indicators do not label non-finite returns as valid",async()=>{
  const extreme = [1e-308,1e308,1e308,1e308,1e308,1e308];
  const snapshots = extreme.map((price,i) => ({date:`2026-02-0${i+1}`,source:"synthetic",
    quotes:{AAA:{price},BBB:{price:10+i}}}));
  const load=()=>({portfolio,prices:{snapshots}});
  const twoSessions=()=>({portfolio,prices:{snapshots:snapshots.slice(0,2)}});

  for (const [tool,input] of [
    ["momentum",{ticker:"AAA",periods:5}],
    ["relative-strength",{ticker:"AAA",benchmark:"BBB",periods:5}],
    ["correlation",{ticker:"AAA",benchmark:"BBB",periods:5}]
  ]) {
    const result=(await request(tool,input,{load})).result;
    assert.equal(result.status,"numeric_out_of_range",tool);
    assert.doesNotMatch(JSON.stringify(result),/"(?:changePct|benchmarkPct|excessPercentagePoints|correlation)":null/);
  }

  const movers=(await request("movers",{},{load:twoSessions})).result;
  assert.equal(movers.status,"partial_numeric_coverage");
  assert.equal(movers.invalidMoves,1);
  assert.equal(movers.paired,1);
  const breadth=(await request("breadth",{},{load:twoSessions})).result;
  assert.equal(breadth.status,"partial_numeric_coverage");
  assert.equal(breadth.invalidMoves,1);

  const largeFinite = [1e-100,1e100,1e-100,1e100,1e-100,1e100];
  const largeSnapshots = largeFinite.map((price,i) => ({date:`2026-03-0${i+1}`,source:"synthetic",
    quotes:{AAA:{price},BBB:{price}}}));
  const largeLoad=()=>({portfolio,prices:{snapshots:largeSnapshots}});
  const largeCorrelation=(await request("correlation",{ticker:"AAA",benchmark:"BBB",periods:5},{load:largeLoad})).result;
  assert.equal(largeCorrelation.status,"ok");
  assert.ok(Math.abs(largeCorrelation.correlation-1)<1e-12);

  const inverseSnapshots = largeFinite.map((price,i) => ({date:`2026-04-0${i+1}`,source:"synthetic",
    quotes:{AAA:{price},BBB:{price:largeFinite.at(i % 2 === 0 ? 1 : 0)}}}));
  const inverseLoad=()=>({portfolio,prices:{snapshots:inverseSnapshots}});
  const inverseCorrelation=(await request("correlation",{ticker:"AAA",benchmark:"BBB",periods:5},{load:inverseLoad})).result;
  assert.equal(inverseCorrelation.status,"ok");
  assert.ok(Math.abs(inverseCorrelation.correlation+1)<1e-12);

  const constantSnapshots = Array.from({length:6},(_,i) => ({date:`2026-05-0${i+1}`,source:"synthetic",
    quotes:{AAA:{price:25},BBB:{price:10+i}}}));
  const constantLoad=()=>({portfolio,prices:{snapshots:constantSnapshots}});
  const constantCorrelation=(await request("correlation",{ticker:"AAA",benchmark:"BBB",periods:5},{load:constantLoad})).result;
  assert.equal(constantCorrelation.status,"constant_series");
  assert.equal(constantCorrelation.correlation,null);
});
test("same-date revisions preserve symbols and resolve overlapping prices by instant",async()=>{
  const snapshots=[...prices.snapshots,{date:"2026-01-06",source:"revision",asOf:"2026-01-06T21:30:00+03:00",quotes:{AAA:{price:15}}}];
  const load=()=>({portfolio,prices:{snapshots}});
  const report=await request("movers",{},{load});
  assert.equal(report.result.status,"mixed_sources");
  assert.deepEqual(report.result.sourceCoverage,[
    {ticker:"AAA",sources:["fixture","revision"],unattributedObservations:0},
    {ticker:"BBB",sources:["fixture"],unattributedObservations:0}
  ]);
  assert.deepEqual(report.sources.sort(),["fixture","revision"]);
  assert.deepEqual(Object.fromEntries(sessions(snapshots).at(-1).quotes.entries()),{
    AAA:{price:15,asOf:"2026-01-06T21:30:00+03:00",source:"revision",ms:Date.parse("2026-01-06T18:30:00Z"),cached:0},
    BBB:{price:26,asOf:"2026-01-06",source:"fixture",ms:Date.parse("2026-01-06T00:00:00Z"),cached:0}
  });
});
