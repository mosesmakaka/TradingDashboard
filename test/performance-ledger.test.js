/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/performance-ledger.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {append,performance,handle,prefix}=require("../scripts/performance-ledger");
const from="2026-01-01",mid="2026-01-06",to="2026-01-11";
const opening={id:"base",date:from,type:"opening",cashMinor:10000,holdings:{ABC:10}};
function setup() {
  const p={account:{currency:"KES",cash:99999},trades:[]};
  append(p,opening);
  return p;
}
function prices(start=10,end=6) {
  return {snapshots:[{date:from,source:"Synthetic test source",quotes:{ABC:{price:start}}},{date:to,source:"Synthetic test source",quotes:{ABC:{price:end}}}]};
}
test("cash flows, net dividends, split, trades and explicit charges reconcile to the closing statement",()=>{
  const p=setup();
  for(const [id,type,date,extra] of [
    ["d","deposit",mid,{amountMinor:10000}],["w","withdrawal",to,{amountMinor:2000}],
    ["div","dividend",mid,{ticker:"ABC",amountMinor:500}],["tax","tax",mid,{amountMinor:100}],
    ["fee","fee",mid,{amountMinor:100}],["s","split",to,{ticker:"ABC",numerator:2,denominator:1}],
    ["close","checkpoint",to,{cashMinor:19400,holdings:{ABC:18}}]
  ]) append(p,{id,type,date,...extra});
  p.trades=[{date:to,ticker:"ABC",side:"sell",qty:2,total:11}];
  const r=performance(p,prices(),from,to);
  assert.equal(r.status,"ok");assert.equal(r.gainMinor,2200);assert.equal(r.netExternalFlowMinor,8000);
  assert.equal(r.points.at(-1).equityMinor,30200);assert.equal(r.returnPct,8.8);
  assert.deepEqual(r.checkpoints,[{date:to,matches:true}]);assert.equal(p.account.cash,99999);
});
test("missing balances and marks suppress unsupported results",()=>{
  assert.equal(performance({account:{}},prices(),from,to).status,"opening_statement_required");
  const p=setup(), stale=prices();
  stale.snapshots[1].quotes.ABC.asOf=mid;
  let r=performance(p,stale,from,to);
  assert.equal(r.status,"missing_endpoint_quotes");assert.equal(r.returnPct,null);
  append(p,{id:"wrong",date:mid,type:"checkpoint",cashMinor:10000,holdings:{ABC:9}});
  assert.equal(performance(p,prices(),from,to).status,"statement_mismatch");
});
test("mixed or unattributed holding quote sources suppress numeric performance",()=>{
  const p=setup(), mixed=prices();
  mixed.snapshots[1].source="Different test source";
  let r=performance(p,mixed,from,to);
  assert.equal(r.status,"mixed_sources");assert.equal(r.gainMinor,null);assert.equal(r.returnPct,null);
  assert.deepEqual(r.sourceCoverage,[{ticker:"ABC",sources:["Different test source","Synthetic test source"],unattributedObservations:0}]);
  const unattributed=prices();
  for (const snapshot of unattributed.snapshots) delete snapshot.source;
  r=performance(p,unattributed,from,to);
  assert.equal(r.status,"source_unavailable");assert.equal(r.gainMinor,null);assert.equal(r.returnPct,null);
  assert.deepEqual(r.sourceCoverage,[{ticker:"ABC",sources:[],unattributedObservations:2}]);
});
test("opening includes start-day events and same-day splits precede trading",()=>{
  const p=setup();
  p.trades=[{date:from,ticker:"ABC",qty:10,total:100},{date:mid,ticker:"ABC",qty:12,total:60,side:"sell"}];
  assert.equal(performance(p,prices(),from,to).status,"invalid_inventory");
  append(p,{id:"s",date:mid,type:"split",ticker:"ABC",numerator:2,denominator:1});
  assert.equal(performance(p,prices(),from,to).points.at(-1).cashMinor,16000);
});
test("retries, immutable corrections and conflicting IDs",()=>{
  const p=setup(), e={type:"dividend",id:"div",date:mid,ticker:"ABC",amountMinor:500};
  assert.equal(append(p,e).created,true);assert.equal(append(p,e).created,false);
  assert.throws(()=>append(p,{...e,amountMinor:501}),{status:409});
  append(p,{id:"fix",date:to,type:"void",targetId:"div"});
  assert.equal(performance(p,prices(),from,to).dividendsMinor,0);
  assert.equal(p.performanceLedger.length,3);
  assert.throws(()=>append(p,{id:"again",date:to,type:"void",targetId:"div"}),{status:409});
});
test("cash imports need classification and enter the ledger once",()=>{
  const p=setup();p.mpesaImports=[{id:"r",date:mid,reconciliation:{status:"cash",appliedMinor:500}}];
  assert.equal(performance(p,prices(),from,to).status,"receipt_classification_required");
  const e={type:"classification",id:"label",date:mid,receiptId:"r",category:"dividend"};
  assert.throws(()=>append(p,{...e,category:"withdrawal"}),{status:409});
  append(p,e);
  const r=performance(p,prices(),from,to);
  assert.equal(r.netExternalFlowMinor,0);assert.equal(r.dividendsMinor,500);assert.equal(r.points.at(-1).cashMinor,10500);
});
test("cash-only periods need no quote and undefined returns stay undefined",()=>{
  const p={account:{},trades:[]};append(p,{...opening,cashMinor:0,holdings:{}});
  append(p,{date:to,type:"deposit",id:"deposit",amountMinor:100});
  const r=performance(p,{snapshots:[]},from,to);assert.equal(r.status,"nonpositive_weighted_capital");assert.equal(r.gainMinor,0);assert.equal(r.returnPct,null);
});
test("same-day cash flows reject unsafe intermediate balances even when the day-end balance is representable",()=>{
  const amount=9_999_999_999_999;
  const performanceLedger=[{id:"open",type:"opening",date:from,cashMinor:5_000_000_000_000,holdings:{}}];
  for(let index=0;index<1000;index++) performanceLedger.push({id:`deposit-${index}`,type:"deposit",date:mid,amountMinor:amount});
  for(let index=0;index<1000;index++) performanceLedger.push({id:`withdrawal-${index}`,type:"withdrawal",date:mid,amountMinor:amount});
  const r=performance({account:{},trades:[],performanceLedger},{snapshots:[]},from,to);
  assert.equal(r.status,"invalid_cash_balance");
});
test("unsupported fractional splits and invalid entry data",()=>{
  const p=setup();
  append(p,{date:mid,type:"split",id:"ratio",ticker:"ABC",numerator:1,denominator:3});
  assert.equal(performance(p,prices(),from,to).status,"fractional_or_unsupported_split");
  for(const change of [{date:"2026-02-30"},{holdings:{ABC:0.3}},{cashMinor:1.1},{userId:"another"},{type:"constructor"}]) {
    assert.throws(()=>append(p,{...opening,...change}),{status:400});
  }
});
test("writes require a trusted origin before reading the request",async()=>{
  await assert.rejects(handle({url:new URL("https://example.test"+prefix+"/entries"),method:"POST",trusted:false,readBody:()=>assert.fail()}),{status:403});
});
