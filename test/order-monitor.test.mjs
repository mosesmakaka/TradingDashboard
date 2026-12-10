/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/order-monitor.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {route,latestDay,evaluate,observation} from "../scripts/order-monitor.mjs";
function fixture(t) {
  const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
  db.exec(readFileSync(new URL("../migrations/0003_order_monitor.sql",import.meta.url),"utf8"));
  db.exec(readFileSync(new URL("../migrations/0005_research_alerts.sql",import.meta.url),"utf8"));
  const env={DB:{prepare(sql){return {bind(...args){const q=db.prepare(sql);return {
    all:()=>({results:q.all(...args)}),first:()=>q.get(...args),run:()=>({meta:q.run(...args)})
  }}}},batch(statements){db.exec("BEGIN");try{const r=statements.map(s=>s.run());db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}}};
  async function call(path,body,userId="one"){
    const url=new URL("https://worker.example/api/v1/monitor"+path);
    const req=new Request(url,{method:body?"POST":"GET",body:body?JSON.stringify(body):undefined});
    const response=await route(req,env,url,{id:"session",userId,credentialId:"key"},{json:(status,b)=>Response.json(b,{status}),bodyJson:r=>r.json(),sameOrigin:()=>true});
    return response.json();
  }
  return {env,call,db};
}
const base={id:"R-7",side:"buy",ticker:"ABC",quantity:10,filled:0,reservedMinor:50000,feesMinor:0,averagePriceMinor:0,status:"open",updatedAt:"2025-01-05T10:00:00Z"};
test("broker reports replay safely, preserve history, settle reservations and stay private",async t=>{
  const {call}=fixture(t);
  const submit=o=>call("/orders/import",{orders:[o]});
  await submit(base);await submit(base);
  const partial={...base,updatedAt:"2025-01-05T11:00:00Z",status:"partial",filled:2,averagePriceMinor:4900,reservedMinor:40000};
  await submit(partial);
  await assert.rejects(submit(base),{status:409});
  assert.equal((await call("")).reservedMinor,40000);
  await submit({...partial,updatedAt:"2025-01-05T12:00:00Z",status:"cancelled",reservedMinor:0});
  assert.equal((await call("/revisions?id=R-7")).revisions.length,3);
  assert.equal((await call("")).reservedMinor,0);
  assert.deepEqual((await call("",null,"two")).orders,[]);
});
const day=(date,price)=>latestDay({snapshots:[{date,source:"test",quotes:{ABC:{price}}}]});
test("crossing re-arms and ignores duplicate and out-of-order observations",async t=>{
  const {env,call}=fixture(t);
  await call("/rules",{id:"r",kind:"above",threshold:10,ticker:"ABC"});
  for(const [date,price] of [["01",9],["02",11],["02",11],["01",8],["03",12],["04",8],["05",10]]) {
    await evaluate(env,"one",day("2025-01-"+date,price));
  }
  const report=await call("");
  assert.deepEqual(report.events.map(e=>e.value),[10,11]);
  assert.deepEqual((await call("",null,"two")).events,[]);
});
test("drawdown uses observed high and concentration requires complete prices",()=>{
 const rule={kind:"drawdown",ticker:"ABC",peak:20,seen:"2024",triggered:0,threshold:10};
 assert.equal(observation(rule,day("2025-01-01",15)).value,25);
 const p={account:{cash:10},trades:[{ticker:"XYZ",qty:1,price:3,total:3,date:"2024-01-01"}]};
 assert.equal(observation({...rule,kind:"concentration"},day("2025-01-01",15),p),null);
});
test("reconciliation presents matching candidates without booking executions",async()=>{
  const {reconcileExecutions}=await import("../scripts/order-monitor.mjs");
  const order={...base,filled:5,averagePriceMinor:400,feesMinor:80};
  const trade={id:"t",qty:5,total:20.8,ticker:"ABC",date:"2025-01-02"};
  assert.equal(reconcileExecutions(order,[trade]).status,"possible_match");
  assert.equal(reconcileExecutions(order,[trade,{...trade,id:"t2"}]).status,"ambiguous");
  assert.equal(reconcileExecutions(order,[{...trade,side:"sell"}]).status,"no_single_trade_match");
});
