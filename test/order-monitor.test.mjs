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
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {route,latestDay,evaluate,monitorTick,observation} from "../scripts/order-monitor.mjs";
function fixture(t) {
  const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
  for(const name of ["0001_initial","0002_multi_user","0003_order_monitor","0004_investor_documents","0005_research_alerts",
    "0006_private_documents","0007_email_send_limits_expiry","0008_purge_monitor_delivery_on_status_change","0009_monitor_delivery_expiry"]){
    db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  }
  db.prepare("INSERT INTO users (id,display_name,status,created_at) VALUES (?,?,?,?)").run("one","One","active","2026-12-10");
  db.prepare("INSERT INTO users (id,display_name,status,created_at) VALUES (?,?,?,?)").run("two","Two","active","2026-12-10");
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
function workerDeviceEnv(token,t) {
  const userId="monitor-device-current-user";
  const sessionHash=token&&createHash("sha256").update(token).digest("hex");
  const queries=[];
  const deviceToken="ab".repeat(32);
  const orderId="owned-order";
  const sqlite=new DatabaseSync(":memory:");
  t.after(()=>sqlite.close());
  for(const name of ["0001_initial","0002_multi_user","0003_order_monitor","0004_investor_documents","0005_research_alerts",
    "0006_private_documents","0007_email_send_limits_expiry","0008_purge_monitor_delivery_on_status_change","0009_monitor_delivery_expiry"]){
    sqlite.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  }
  sqlite.prepare("INSERT INTO users (id,display_name,status,created_at) VALUES (?,?,?,?)").run(userId,"Current","active","2026-12-10");
  sqlite.prepare("INSERT INTO users (id,display_name,status,created_at) VALUES (?,?,?,?)").run("monitor-device-previous-user","Previous","active","2026-12-10");
  const addCredential=sqlite.prepare("INSERT INTO credentials (id,public_key,counter,transports,label,created_at,device_type,backed_up,user_id) VALUES (?, ?, 0, '[]', 'Fixture', '2026-12-10', 'singleDevice', 0, ?)");
  addCredential.run("current-credential","fixture",userId);
  addCredential.run("old-credential","fixture","monitor-device-previous-user");
  sqlite.prepare("INSERT INTO sessions (token_hash,credential_id,expires_at,user_id) VALUES (?,?,?,?)").run(sessionHash,"current-credential",Date.now()+60_000,userId);
  sqlite.prepare("INSERT INTO monitor_orders (user_id,id,stamp,body) VALUES (?,?,?,?)").run(userId,orderId,"2026-12-10T00:00:00Z",JSON.stringify({id:orderId}));
  sqlite.prepare("INSERT INTO monitor_orders (user_id,id,stamp,body) VALUES (?,?,?,?)").run("monitor-device-previous-user","another-users-order","2026-12-10T00:00:00Z",JSON.stringify({id:"another-users-order"}));
  sqlite.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run(deviceToken,"monitor-device-previous-user","old-session","old-credential","old-order");
  sqlite.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run(deviceToken,"private-old-order",'{"private":true}',Date.now()+60_000);
  const currentDevice="cd".repeat(32);
  sqlite.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run(currentDevice,userId,sessionHash,"current-credential","");
  sqlite.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run(currentDevice,"research/current","{\"private\":\"current\"}",Date.now()+60_000);
  sqlite.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run(deviceToken,"research/previous","{\"private\":\"previous\"}",Date.now()+60_000);
  sqlite.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run(currentDevice,"order/current","{\"private\":\"order\"}",Date.now()+60_000);
  sqlite.prepare("INSERT INTO monitor_research_subscriptions VALUES (?,?)").run(userId,"2026-12-10T00:00:00Z");
  sqlite.prepare("INSERT INTO monitor_research_subscriptions VALUES (?,?)").run("monitor-device-previous-user","2026-12-10T00:00:00Z");
  const DB={
    prepare(sql) {
      queries.push(sql);
      let values=[];
      let prepared=sqlite.prepare(sql);
      const statement={
        sql,
        get values(){return values;},
        bind(...boundValues){values=boundValues;prepared=sqlite.prepare(sql);return statement;},
        async first(){return prepared.get(...values)??null;},
        async all(){return {results:prepared.all(...values)};},
        async run(){const result=prepared.run(...values);return {meta:{changes:result.changes}};}
      };
      return statement;
    },
    async batch(statements){
      sqlite.exec("BEGIN");
      try{
        const results=statements.map(statement=>{
          const result=sqlite.prepare(statement.sql).run(...statement.values);
          return {meta:{changes:result.changes}};
        });
        sqlite.exec("COMMIT");
        return results;
      }catch(error){sqlite.exec("ROLLBACK");throw error;}
    }
  };
  return {
    env:{DB,APNS_KEY_P8:"test",APNS_TEAM_ID:"test",APNS_KEY_ID:"test",APNS_ENV:"sandbox"},
    queries,userId,deviceToken,orderId,
    sqlite,
    get device(){return sqlite.prepare("SELECT token,user_id AS userId,session_hash AS sessionHash,credential_id AS credentialId,order_id AS orderId FROM monitor_devices WHERE token=?").get(deviceToken);},
    get deliveries(){return sqlite.prepare("SELECT token,event_key AS eventKey,payload,expires FROM monitor_delivery WHERE token=?").all(deviceToken);},
    currentDevice,
    subscription(owner=userId){return sqlite.prepare("SELECT user_id,started_at FROM monitor_research_subscriptions WHERE user_id=?").get(owner)??null;},
    deliveryRows(){return sqlite.prepare("SELECT token,event_key AS eventKey,payload FROM monitor_delivery ORDER BY token,event_key").all();}
  };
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

test("Worker device registration rejects invalid tokens and foreign orders without writes",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-device-validation-session";
  const state=workerDeviceEnv(token,t);
  const beforeDevice=state.device,beforeDelivery=state.deliveries;
  const send=body=>worker.fetch(new Request("https://portfolio.example/api/v1/monitor/device",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example","content-type":"application/json"},body:JSON.stringify(body)
  }),state.env);
  for(const [body,status,message] of [
    [{token:"not-a-push-token"},400,"Invalid push token."],
    [{token:state.deviceToken,orderId:"another-users-order"},404,"Unknown order."]
  ]){
    const response=await send(body);
    assert.equal(response.status,status);
    assert.deepEqual(await response.json(),{error:message});
    assert.deepEqual(state.device,beforeDevice,"rejected registration must preserve device ownership");
    assert.deepEqual(state.deliveries,beforeDelivery,"rejected registration must not delete or expose queued payloads");
  }
  assert.equal(state.queries.filter(sql=>sql==="SELECT id FROM monitor_orders WHERE user_id=? AND id=?").length,1);
});

test("Worker device registration clears previous-owner deliveries before rebinding the installation",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-device-rebind-session";
  const state=workerDeviceEnv(token,t);
  const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor/device",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example","content-type":"application/json"},
    body:JSON.stringify({token:state.deviceToken,orderId:state.orderId})
  }),state.env);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true});
  assert.deepEqual({...state.device},{
    token:state.deviceToken,userId:state.userId,sessionHash:createHash("sha256").update(token).digest("hex"),
    credentialId:"current-credential",orderId:state.orderId
  });
  assert.deepEqual(state.deliveries,[],"queued notification for prior owner must be discarded during token rebind");
  assert.deepEqual(state.queries,[workerSQL.session,"SELECT id FROM monitor_orders WHERE user_id=? AND id=?",
    "DELETE FROM monitor_delivery WHERE token=? AND EXISTS(SELECT 1 FROM monitor_devices WHERE token=? AND user_id<>?)",
    "INSERT OR REPLACE INTO monitor_devices VALUES(?,?,?,?,?)"]);
});

test("Worker research-alert opt-out removes only the account's subscription and queued alerts",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-research-alert-session";
  const state=workerDeviceEnv(token,t);
  const send=(body,env=state.env)=>worker.fetch(new Request("https://portfolio.example/api/v1/monitor/research-alerts",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example","content-type":"application/json"},body:JSON.stringify(body)
  }),env);
  const before=state.deliveryRows();
  const invalid=await send({enabled:"false"});
  assert.equal(invalid.status,400);
  assert.deepEqual(await invalid.json(),{error:"Choose whether to receive research alerts."});
  assert.deepEqual(state.deliveryRows(),before,"invalid preference must not mutate deliveries");
  assert.ok(state.subscription(),"invalid preference must preserve the subscription");
  const unconfigured=await send({enabled:true},{DB:state.env.DB});
  assert.equal(unconfigured.status,503);
  assert.deepEqual(await unconfigured.json(),{error:"Remote delivery is awaiting Apple push configuration."});
  assert.ok(state.subscription(),"unavailable opt-in must not change subscription state");
  assert.deepEqual(state.deliveryRows(),before,"unavailable opt-in must not mutate queued notifications");

  const disabled=await send({enabled:false});
  assert.equal(disabled.status,200);
  assert.deepEqual(await disabled.json(),{ok:true});
  assert.equal(state.subscription(),null);
  assert.ok(state.subscription("monitor-device-previous-user"),"another tenant's preference must remain");
  const remaining=state.deliveryRows();
  assert.ok(remaining.some(row=>row.token===state.deviceToken&&row.eventKey==="research/previous"),"other tenant's queued research alert must remain");
  assert.ok(remaining.some(row=>row.token===state.currentDevice&&row.eventKey==="order/current"),"non-research notification for this account must remain");
  assert.equal(remaining.some(row=>row.token===state.currentDevice&&row.eventKey.startsWith("research/")),false,"this account's queued research alerts must be removed");

  const report=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor",{
    headers:{cookie:"__Host-admin_session="+token}
  }),state.env);
  assert.equal(report.status,200);
  assert.equal((await report.json()).researchAlerts,false);
});

test("Worker rule dispatch persists new rules, evaluates armed rules idempotently and rejects conflicts",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-rule-dispatch-session";
  const state=workerDeviceEnv(token,t);
  state.sqlite.prepare("INSERT INTO app_meta (key,value) VALUES (?,?)").run("nse-day/2026-12-10",JSON.stringify({
    date:"2026-12-10",asOf:"2026-12-10T10:00:00+03:00",source:"synthetic test",quotes:{ABC:{price:10}}
  }));
  state.sqlite.prepare("INSERT INTO monitor_rules (user_id,id,kind,ticker,threshold,seen,value,peak,triggered) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(state.userId,"rule-crossing","above","ABC",5,"2026-12-09T10:00:00+03:00",4,4,0);
  const send=body=>worker.fetch(new Request("https://portfolio.example/api/v1/monitor/rules",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example","content-type":"application/json"},body:JSON.stringify(body)
  }),state.env);
  const rule={id:"rule-crossing",kind:"above",ticker:"ABC",threshold:5};
  const registered=await send(rule);
  assert.equal(registered.status,200);
  assert.deepEqual(await registered.json(),{ok:true});
  const report=async()=>{
    const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor",{headers:{cookie:"__Host-admin_session="+token}}),state.env);
    assert.equal(response.status,200);
    return response.json();
  };
  let current=await report();
  assert.equal(current.rules.length,1);
  assert.equal(current.rules[0].seen,"2026-12-10T07:00:00.000Z");
  assert.equal(current.events.length,1);
  assert.equal(current.events[0].value,10);
  const duplicate=await send(rule);
  assert.equal(duplicate.status,200);
  current=await report();
  assert.equal(current.events.length,1,"replaying the observation must not duplicate its event");

  const newRule={id:"rule-new",kind:"above",ticker:"ABC",threshold:5};
  const inserted=await send(newRule);
  assert.equal(inserted.status,200);
  current=await report();
  assert.equal(current.rules.length,2,"new rule must persist through the dispatcher");
  assert.ok(current.rules.some(saved=>saved.id===newRule.id&&saved.seen==="2026-12-10T07:00:00.000Z"));
  assert.equal(current.events.length,1,"initial quote establishes state without claiming a prior threshold crossing");

  const beforeConflictRules=state.sqlite.prepare("SELECT id,ticker,kind,threshold,seen,value,peak,triggered FROM monitor_rules WHERE user_id=? ORDER BY id").all(state.userId).map(row=>({...row}));
  const beforeConflictEvents=state.sqlite.prepare("SELECT rule_id,stamp,body FROM monitor_events WHERE user_id=? ORDER BY seq").all(state.userId).map(row=>({...row}));
  const conflict=await send({...rule,ticker:"XYZ"});
  assert.equal(conflict.status,409);
  assert.deepEqual(await conflict.json(),{error:"Rule ID already used."});
  current=await report();
  assert.ok(current.rules.some(saved=>saved.id===rule.id&&saved.ticker==="ABC"&&saved.threshold===5));
  assert.ok(current.rules.some(saved=>saved.id===newRule.id&&saved.ticker==="ABC"&&saved.threshold===5));
  assert.equal(current.events.length,1);
  assert.deepEqual(state.sqlite.prepare("SELECT id,ticker,kind,threshold,seen,value,peak,triggered FROM monitor_rules WHERE user_id=? ORDER BY id").all(state.userId).map(row=>({...row})),beforeConflictRules,
    "conflicting ID reuse must preserve the complete saved rule state");
  assert.deepEqual(state.sqlite.prepare("SELECT rule_id,stamp,body FROM monitor_events WHERE user_id=? ORDER BY seq").all(state.userId).map(row=>({...row})),beforeConflictEvents,
    "conflicting ID reuse must preserve the event journal");
});

test("Worker order revisions return only the authenticated tenant's history without writes",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-revision-history-session";
  const state=workerDeviceEnv(token,t);
  const insert=state.sqlite.prepare("INSERT INTO monitor_revisions (user_id,id,stamp,body) VALUES (?,?,?,?)");
  const current=[
    {id:"shared-order",ticker:"ABC",side:"buy",quantity:4,filled:0,status:"open",updatedAt:"2026-12-09T10:00:00Z"},
    {id:"shared-order",ticker:"ABC",side:"buy",quantity:4,filled:2,status:"partial",updatedAt:"2026-12-10T10:00:00Z"}
  ];
  const previous={id:"shared-order",ticker:"XYZ",side:"sell",quantity:8,filled:8,status:"filled",updatedAt:"2026-12-10T11:00:00Z"};
  for(const order of current)insert.run(state.userId,order.id,order.updatedAt,JSON.stringify(order));
  insert.run("monitor-device-previous-user",previous.id,previous.updatedAt,JSON.stringify(previous));
  insert.run("monitor-device-previous-user","foreign-only","2026-12-10T12:00:00Z",JSON.stringify({...previous,id:"foreign-only"}));
  const before=state.sqlite.prepare("SELECT user_id,id,stamp,body FROM monitor_revisions ORDER BY user_id,id,stamp").all().map(row=>({...row}));
  const get=id=>worker.fetch(new Request("https://portfolio.example/api/v1/monitor/revisions"+(id===null?"":"?id="+encodeURIComponent(id)),{
    headers:{cookie:"__Host-admin_session="+token}
  }),state.env);

  const own=await get("shared-order");
  assert.equal(own.status,200);
  assert.deepEqual(await own.json(),{revisions:current});
  const foreign=await get("foreign-only");
  assert.equal(foreign.status,200);
  assert.deepEqual(await foreign.json(),{revisions:[]},"another tenant's existing order ID must appear absent");
  for(const id of [null,"bad/id"]){
    const invalid=await get(id);
    assert.equal(invalid.status,400);
    assert.deepEqual(await invalid.json(),{error:"Invalid order ID."});
  }
  assert.deepEqual(state.sqlite.prepare("SELECT user_id,id,stamp,body FROM monitor_revisions ORDER BY user_id,id,stamp").all().map(row=>({...row})),before,
    "revision-history reads and invalid IDs must not mutate either tenant's journal");
});

test("Worker order import dispatch persists the report and schedules one delivery task",async t=>{
  const {default:worker}=await import("../worker.mjs");
  const token="monitor-order-import-dispatch-session";
  const state=workerDeviceEnv(token,t);
  state.sqlite.prepare("DELETE FROM monitor_revisions WHERE user_id=?").run(state.userId);
  state.sqlite.prepare("DELETE FROM monitor_orders WHERE user_id=?").run(state.userId);
  const env={DB:state.env.DB};
  const scheduled=[];
  const outboundCalls=[];
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(...args)=>{outboundCalls.push(args[0]);throw new Error("Unexpected outbound push request in an unconfigured environment");};
  t.after(()=>{globalThis.fetch=originalFetch;});
  const order={id:"imported-order",ticker:"ABC",side:"buy",quantity:10,filled:0,reservedMinor:25000,
    averagePriceMinor:0,feesMinor:0,status:"open",updatedAt:new Date().toISOString()};
  const request=(origin)=>new Request("https://portfolio.example/api/v1/monitor/orders/import",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin,"content-type":"application/json"},body:JSON.stringify({orders:[order]})
  });
  const denied=await worker.fetch(request("https://attacker.example"),env,{waitUntil(promise){scheduled.push(promise);}});
  assert.equal(denied.status,403);
  assert.deepEqual(await denied.json(),{error:"A same-origin POST is required."});
  assert.equal(state.sqlite.prepare("SELECT COUNT(*) AS count FROM monitor_orders WHERE id=?").get(order.id).count,0,
    "cross-origin import must not persist the broker report");
  assert.equal(state.sqlite.prepare("SELECT COUNT(*) AS count FROM monitor_revisions WHERE id=?").get(order.id).count,0,
    "cross-origin import must not create history");
  assert.equal(scheduled.length,0,"denied import must not schedule delivery work");
  const response=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor/orders/import",{
    method:"POST",headers:{cookie:"__Host-admin_session="+token,origin:"https://portfolio.example","content-type":"application/json"},body:JSON.stringify({orders:[order]})
  }),env,{waitUntil(promise){scheduled.push(promise);}});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true});
  assert.equal(scheduled.length,1,"successful import must schedule exactly one delivery task");
  await Promise.all(scheduled);
  const saved=state.sqlite.prepare("SELECT user_id,stamp,body FROM monitor_orders WHERE id=?").get(order.id);
  assert.equal(saved.user_id,state.userId);
  assert.equal(saved.stamp,new Date(order.updatedAt).toISOString());
  assert.equal(JSON.parse(saved.body).reservedMinor,25000);
  const revisions=state.sqlite.prepare("SELECT user_id,id,stamp,body FROM monitor_revisions WHERE id=?").all(order.id);
  assert.equal(revisions.length,1,"the inserted report must record one history revision");
  assert.equal(revisions[0].user_id,state.userId);

  const report=await worker.fetch(new Request("https://portfolio.example/api/v1/monitor",{
    headers:{cookie:"__Host-admin_session="+token}
  }),env);
  assert.equal(report.status,200);
  const body=await report.json();
  assert.equal(body.pushConfigured,false,"the fixture must not enable Apple push");
  assert.equal(body.reservedMinor,25000);
  assert.deepEqual(body.orders,[JSON.parse(saved.body)]);
  assert.deepEqual(outboundCalls,[],"delivery work must not call APNs without push configuration");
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
test("account status transitions purge only that account's queued monitor deliveries",async t=>{
  const {db}=fixture(t);
  db.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run("device-one","one","session-one","credential-one","");
  db.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run("device-two","two","session-two","credential-two","");
  db.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run("device-one","rule/one","{\"account\":\"one\"}",Date.now()+60_000);
  db.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run("device-two","rule/two","{\"account\":\"two\"}",Date.now()+60_000);

  db.prepare("UPDATE users SET status='disabled' WHERE id='one'").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE token='device-one'").get().count,0,
    "deactivation must purge queued private alerts");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE token='device-two'").get().count,1,
    "deactivation must preserve other tenants' queued alerts");

  db.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)").run("device-one","stale-before-reactivation","{\"account\":\"one\"}",Date.now()+60_000);
  db.prepare("UPDATE users SET status='active' WHERE id='one'").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE token='device-one'").get().count,0,
    "reactivation must purge any legacy delivery queued while the account was inactive");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE token='device-two'").get().count,1);
});
test("scheduled and direct monitor evaluation skip disabled accounts and resume on reactivation",async t=>{
  const {env,db}=fixture(t);
  db.prepare("INSERT INTO users (id,display_name,status,created_at) VALUES (?,?,?,?)").run("inactive","Inactive","disabled","2026-12-10");
  const rule=db.prepare("INSERT INTO monitor_rules (user_id,id,kind,ticker,threshold,seen,value,peak,triggered) VALUES (?,?,?,?,?,?,?,?,?)");
  for(const user of ["one","inactive"]) rule.run(user,"crossing","above","ABC",10,"2025-01-01T00:00:00.000Z",9,9,0);

  await monitorTick(env,day("2025-01-02",11));
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_events WHERE user_id='one'").get().count,1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_events WHERE user_id='inactive'").get().count,0);
  assert.equal(db.prepare("SELECT seen FROM monitor_rules WHERE user_id='inactive'").get().seen,"2025-01-01T00:00:00.000Z",
    "disabled account rules must not be evaluated or advanced by the scheduled tick");

  await evaluate(env,"inactive",day("2025-01-03",12));
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_events WHERE user_id='inactive'").get().count,0,
    "direct evaluator calls must also fail closed for inactive accounts");

  db.prepare("UPDATE users SET status='active' WHERE id='inactive'").run();
  await evaluate(env,"inactive",day("2025-01-04",12));
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_events WHERE user_id='inactive'").get().count,1,
    "reactivation resumes at the next observation without replaying the skipped day");
  assert.equal(db.prepare("SELECT stamp FROM monitor_events WHERE user_id='inactive'").get().stamp,"2025-01-04T00:00:00.000Z");

  rule.run("one","racing","above","ABC",10,"2025-01-04T00:00:00.000Z",9,9,0);
  db.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run("device-one","one","session-one","credential-one","");
  const batch=env.DB.batch.bind(env.DB);
  env.DB.batch=async statements=>{
    db.prepare("UPDATE users SET status='disabled' WHERE id='one'").run();
    return batch(statements);
  };
  await evaluate(env,"one",day("2025-01-05",11));
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_events WHERE user_id='one' AND stamp='2025-01-05T00:00:00.000Z'").get().count,0,
    "write-time active checks must block an event when the account is disabled after rule loading");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE token='device-one'").get().count,0,
    "write-time active checks must also block queued pushes during the status race");
  assert.equal(db.prepare("SELECT seen FROM monitor_rules WHERE user_id='one' AND id='racing'").get().seen,"2025-01-04T00:00:00.000Z",
    "the concurrent deactivation must not advance the rule state");
});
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
