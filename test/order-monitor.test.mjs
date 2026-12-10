import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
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
const workerSQL={
  session:"SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)",
  rules:"SELECT id,ticker,kind,threshold,seen FROM monitor_rules WHERE user_id=? ORDER BY ticker",
  events:"SELECT body FROM monitor_events WHERE user_id=? ORDER BY seq DESC LIMIT 100",
  orders:"SELECT body FROM monitor_orders WHERE user_id=? ORDER BY stamp DESC",
  reconciliationOrder:"SELECT body FROM monitor_orders WHERE user_id=? AND id=?",
  portfolio:"SELECT value FROM user_dashboard_data WHERE user_id=? AND key='portfolio'",
  research:"SELECT started_at FROM monitor_research_subscriptions WHERE user_id=?"
};
function workerDispatchEnv(token, options={}){
  const userId="monitor-dispatch-test-user";
  const sessionHash=token&&createHash("sha256").update(token).digest("hex");
  const queries=[];
  const rule={id:"rule-abc",ticker:"ABC",kind:"above",threshold:15,seen:""};
  const event={ticker:"ABC",kind:"above",asOf:"2026-02-02T10:00:00Z",previous:14,value:15};
  const order={id:"order-abc",ticker:"ABC",side:"buy",status:"open",updatedAt:"2026-02-02T10:00:00Z",
    quantity:3,filled:1,remaining:2,reservedMinor:25000,averagePriceMinor:1000,feesMinor:20};
  const reconciliationOrders=new Map(options.reconciliationOrders || [[order.id,order]]);
  const portfolio={trades:options.trades || []};
  const DB={
    prepare(sql){
      queries.push(sql);
      assert.ok(Object.values(workerSQL).includes(sql),`Unexpected Worker D1 SQL: ${sql}`);
      let values=[];
      const statement={
        bind(...boundValues){values=boundValues;return statement;},
        async first(){
          if(sql===workerSQL.session){
            assert.deepEqual(values,[sessionHash]);
            return {user_id:userId,credential_id:"monitor-test-credential",expires_at:Date.now()+60_000};
          }
          if(sql===workerSQL.research){
            assert.deepEqual(values,[userId]);
            return {started_at:"2026-02-01T00:00:00Z"};
          }
          if(sql===workerSQL.reconciliationOrder){
            assert.equal(values[0],userId,"order lookup must be scoped to the signed-in user");
            return reconciliationOrders.has(values[1]) ? {body:JSON.stringify(reconciliationOrders.get(values[1]))} : null;
          }
          if(sql===workerSQL.portfolio){
            assert.deepEqual(values,[userId]);
            return {value:JSON.stringify(portfolio)};
          }
          assert.fail(`Unexpected Worker D1 first(): ${sql}`);
        },
        async all(){
          assert.deepEqual(values,[userId]);
          if(sql===workerSQL.rules)return {results:[rule]};
          if(sql===workerSQL.events)return {results:[{body:JSON.stringify(event)}]};
          if(sql===workerSQL.orders)return {results:[{body:JSON.stringify(order)}]};
          assert.fail(`Unexpected Worker D1 all(): ${sql}`);
        },
        async run(){assert.fail(`Unexpected Worker D1 write: ${sql}`);}
      };
      return statement;
    },
    batch(){assert.fail("Unexpected Worker D1 batch.");}
  };
  return {env:{DB},queries,userId,rule,event,order,reconciliationOrders,portfolio};
}
const base={id:"R-7",side:"buy",ticker:"ABC",quantity:10,filled:0,reservedMinor:50000,feesMinor:0,averagePriceMinor:0,status:"open",updatedAt:"2025-01-05T10:00:00Z"};

test("Worker monitor route rejects anonymous requests before monitor-state SQL",async()=>{
  const {default:worker}=await import("../worker.mjs");
  const {env,queries}=workerDispatchEnv();
  const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor"),env);
  assert.equal(response.status,401);
  assert.deepEqual(await response.json(),{error:"Sign in with a passkey to continue."});
  assert.deepEqual(queries,[]);
});

test("authenticated Worker monitor GET returns report fields consumed by the iPhone clients",async()=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-dispatch-authenticated-session";
  const {env,queries,rule,event,order}=workerDispatchEnv(token);
  const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor",{
    headers:{cookie:"__Host-admin_session="+token}
  }),env);
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/application\/json/);
  assert.deepEqual(await response.json(),{
    rules:[rule],events:[event],orders:[order],reservedMinor:25000,pushConfigured:false,researchAlerts:true
  });
  assert.deepEqual(queries,[workerSQL.session,workerSQL.rules,workerSQL.events,workerSQL.orders,workerSQL.research]);
});

test("authenticated cross-origin Worker monitor POST rejects before parsing or monitor-state SQL",async()=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-dispatch-cross-origin-session";
  const {env,queries}=workerDispatchEnv(token);
  const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor/rules",{
    method:"POST",
    headers:{
      cookie:"__Host-admin_session="+token,
      origin:"https://attacker.example",
      "content-type":"application/json"
    },
    body:"{ malformed JSON"
  }),env);
  assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{error:"A same-origin POST is required."});
  assert.deepEqual(queries,[workerSQL.session]);
});


test("authenticated Worker reconciliation route returns suggestions without booking trades",async()=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-reconciliation-authenticated-session";
  const filledOrder={id:"reconcile-possible",ticker:"ABC",side:"buy",status:"filled",updatedAt:"2026-02-02T10:00:00Z",
    quantity:5,filled:5,remaining:0,reservedMinor:0,averagePriceMinor:400,feesMinor:80};
  const ambiguousOrder={...filledOrder,id:"reconcile-ambiguous"};
  const unmatchedOrder={...filledOrder,id:"reconcile-none"};
  const incomparableOrder={...filledOrder,id:"reconcile-no-total",filled:0};
  const candidate={id:"execution-one",ticker:"ABC",side:"buy",qty:5,total:20.8,date:"2026-02-01"};
  const secondCandidate={...candidate,id:"execution-two"};
  const wrongSide={...candidate,id:"other-side",side:"sell"};
  const {env,queries,reconciliationOrders,portfolio,userId}=workerDispatchEnv(token,{
    reconciliationOrders:[filledOrder,ambiguousOrder,unmatchedOrder,incomparableOrder].map(item=>[item.id,item])
  });
  const beforeOrders=JSON.stringify([...reconciliationOrders]);
  const call=async query=>{
    const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor/reconciliation"+query,{
      headers:{cookie:"__Host-admin_session="+token}
    }),env);
    return {status:response.status,body:await response.json()};
  };
  for(const [id,trades,expected] of [
    [filledOrder.id,[candidate],{status:"possible_match",candidates:[{id:"execution-one",date:"2026-02-01"}]}],
    [ambiguousOrder.id,[candidate,secondCandidate],{status:"ambiguous",candidates:[{id:"execution-one",date:"2026-02-01"},{id:"execution-two",date:"2026-02-01"}]}],
    [unmatchedOrder.id,[wrongSide],{status:"no_single_trade_match",candidates:[]}],
    [incomparableOrder.id,[],{status:"no_comparable_total",candidates:[]}]
  ]){
    portfolio.trades=structuredClone(trades);
    const inputTrades=JSON.stringify(portfolio.trades);
    const result=await call("?id="+encodeURIComponent(id));
    assert.equal(result.status,200);
    assert.deepEqual(result.body,expected);
    assert.equal(JSON.stringify(portfolio.trades),inputTrades,"reconciliation must not mutate the portfolio");
  }
  for(const query of ["", "?id=bad%2Fid"]){
    const result=await call(query);
    assert.equal(result.status,400);
    assert.deepEqual(result.body,{error:"Invalid order ID."});
  }
  const unknown=await call("?id=unknown-order");
  assert.equal(unknown.status,404);
  assert.deepEqual(unknown.body,{error:"Unknown order."});
  assert.deepEqual(JSON.stringify([...reconciliationOrders]),beforeOrders,"reconciliation must not mutate saved order state");
  assert.ok(queries.every(query=>query===workerSQL.session || query===workerSQL.reconciliationOrder || query===workerSQL.portfolio));
  assert.ok(queries.includes(workerSQL.reconciliationOrder));
  assert.ok(queries.includes(workerSQL.portfolio));
  assert.ok(userId);
});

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
