/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/order-monitor.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import calc from "../public/js/calc.js";
import market from "./research/market.js";
import { sendPush, configured } from "./order-push.mjs";
import { pruneExpiredMonitorDeliveries } from "./monitor-delivery-cleanup.mjs";

const base="/api/v1/monitor";
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const textID=value=>typeof value==="string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value);
const symbol=value=>typeof value==="string" && /^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(value);
const terminal=new Set(["filled","cancelled","expired","rejected"]);
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const rows=async statement=>(await statement.all()).results;
const sha=async value=>Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))).toString("hex");
export function normalizeOrder(raw) {
  if (!raw || !textID(raw.id) || !symbol(raw.ticker) || !["buy","sell"].includes(raw.side) ||
      !["open","partial",...terminal].includes(raw.status)) fail("Invalid broker order identifier, ticker, side or status.");
  const {quantity,filled,reservedMinor,averagePriceMinor,feesMinor}=raw;
  if (![quantity,filled,reservedMinor,averagePriceMinor,feesMinor].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12) ||
      !quantity || filled>quantity || Boolean(filled)!==Boolean(averagePriceMinor) ||
      (raw.status==="filled")!==(filled===quantity) || (raw.status==="partial" && !filled) ||
      (["open","rejected"].includes(raw.status) && filled) || ((terminal.has(raw.status)||raw.side==="sell") && reservedMinor)) fail("Inconsistent quantities, cumulative prices, fees or remaining cash reservation.");
  if(typeof raw.updatedAt!=="string" || !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d\d:\d\d)$/.test(raw.updatedAt) ||
      !Number.isFinite(Date.parse(raw.updatedAt)) || Date.parse(raw.updatedAt)>Date.now()+60000) fail("Supply the broker report timestamp with timezone.");
  return {id:raw.id,ticker:raw.ticker,side:raw.side,quantity,filled,remaining:quantity-filled,status:raw.status,
    reservedMinor,averagePriceMinor,feesMinor,updatedAt:new Date(raw.updatedAt).toISOString()};
}
export function revision(old,order) {
  if(!old) return true;
  if(JSON.stringify(old)===JSON.stringify(order)) return false;
  if(order.updatedAt<=old.updatedAt || terminal.has(old.status) || order.quantity!==old.quantity ||
     order.side!==old.side || order.ticker!==old.ticker || order.filled<old.filled) fail("Order revision conflicts with a newer or terminal broker record.",409);
  return true;
}
export function observation(rule,day,portfolio) {
  const quote=day?.quotes.get(rule.ticker);
  if(!quote) return null;
  const stamp=new Date(quote.ms).toISOString();
  if(stamp<=rule.seen) return null;
  const peak=Math.max(rule.peak || 0,quote.price);
  let value=quote.price;
  if(rule.kind==="drawdown") value=100*(peak-quote.price)/peak;
  if(rule.kind==="concentration") {
    if(!portfolio || !Number.isFinite(portfolio.account.cash)) return null;
    const {rows}=calc.buildPositions(portfolio.trades,Object.fromEntries(day.quotes));
    if(rows.some(r=>r.estimated)) return null;
    const total=rows.reduce((sum,r)=>sum+r.val,portfolio.account.cash);
    if(total<=0) return null;
    value=100*(rows.find(r=>r.ticker===rule.ticker)?.val || 0)/total;
  }
  const triggered=rule.kind==="below"?value<=rule.threshold:value>=rule.threshold;
  return {stamp,value,peak,triggered,fire:Boolean(rule.seen && !rule.triggered && triggered),source:quote.source};
}
export async function evaluate(env,user,day) {
  if(!day) return;
  const rules=await rows(stmt(env,`SELECT r.* FROM monitor_rules r
    JOIN users u ON u.id=r.user_id AND u.status='active' WHERE r.user_id=?`,user));
  let portfolio;
  if(rules.some(r=>r.kind==="concentration")) {
    const p=await stmt(env,"SELECT value FROM user_dashboard_data WHERE user_id=? AND key='portfolio'",user).first();
    if(p) portfolio=JSON.parse(p.value);
  }
  for(const rule of rules) {
    const o=observation(rule,day,portfolio);
    if(!o) continue;
    const batch=[];
    if(o.fire) {
      const body={id:rule.id,ticker:rule.ticker,kind:rule.kind,threshold:rule.threshold,previous:rule.value,
        value:o.value,asOf:o.stamp,source:o.source};
      batch.push(stmt(env,`INSERT OR IGNORE INTO monitor_events(user_id,rule_id,stamp,body)
       SELECT r.user_id,r.id,?,? FROM monitor_rules r JOIN users u ON u.id=r.user_id AND u.status='active'
       WHERE r.user_id=? AND r.id=? AND r.seen=?`,o.stamp,JSON.stringify(body),user,rule.id,rule.seen));
      batch.push(stmt(env,`INSERT OR IGNORE INTO monitor_delivery SELECT d.token,?,?,? FROM monitor_devices d
       JOIN monitor_rules r ON r.user_id=d.user_id JOIN users u ON u.id=r.user_id AND u.status='active'
       WHERE d.user_id=? AND d.order_id='' AND r.id=? AND r.seen=?`,
       rule.id+"/"+o.stamp,JSON.stringify({aps:{alert:{title:"Ziidi market alert",body:rule.ticker+" reached your "+rule.kind+" threshold."}},ruleID:rule.id,asOf:o.stamp}),Date.now()+86400000,user,rule.id,rule.seen));
    }
    batch.push(stmt(env,`UPDATE monitor_rules SET seen=?,value=?,peak=?,triggered=? WHERE user_id=? AND id=? AND seen=?
      AND EXISTS (SELECT 1 FROM users WHERE id=monitor_rules.user_id AND status='active')`,
      o.stamp,o.value,o.peak,Number(o.triggered),user,rule.id,rule.seen));
    await env.DB.batch(batch);
  }
}
export async function monitorTick(env,day) {
  if(day) {
    let after="";
    while(true) {
      const users=await rows(stmt(env,`SELECT DISTINCT r.user_id FROM monitor_rules r
        JOIN users u ON u.id=r.user_id AND u.status='active'
        WHERE r.user_id>? ORDER BY r.user_id LIMIT 50`,after));
      for(const u of users) await evaluate(env,u.user_id,day);
      if(users.length<50) break;
      after=users.at(-1).user_id;
    }
  }
  await deliver(env);
}
export const latestDay=prices=>market.sessions(prices.snapshots).at(-1);
export async function deliver(env, limit = 40) {
  try { await pruneExpiredMonitorDeliveries(env.DB); }
  catch { console.warn("Expired monitor delivery cleanup deferred"); }
  if(!configured(env)) return;
  const items=await rows(stmt(env,`SELECT q.*,d.order_id FROM monitor_delivery q JOIN monitor_devices d ON d.token=q.token
    JOIN users u ON u.id=d.user_id JOIN credentials c ON c.id=d.credential_id AND c.user_id=d.user_id
    WHERE u.status='active' ORDER BY q.expires LIMIT ?`,limit));
  for(const item of items) {
    let result;
    try { result=await sendPush(env,item); }
    catch(error) {
      console.warn("Apple delivery failed; queued for retry",error?.name || "Error");
      continue;
    }
    if(result==="invalid") await stmt(env,"DELETE FROM monitor_devices WHERE token=?",item.token).run();
    if(result!=="retry") await stmt(env,"DELETE FROM monitor_delivery WHERE token=? AND event_key=? AND payload=?",item.token,item.event_key,item.payload).run();
  }
}
export function reconcileExecutions(order,trades) {
  const gross=order.filled*order.averagePriceMinor;
  const total=order.side==="buy"?gross+order.feesMinor:gross-order.feesMinor;
  if(!Number.isSafeInteger(total) || !order.filled) return {status:"no_comparable_total",candidates:[]};
  // A value match alone cannot establish broker identity; return the possible records for review.
  const candidates=trades.filter(t=>t.ticker===order.ticker && (t.side || "buy")===order.side &&
    t.qty===order.filled && Math.round(t.total*100)===total && t.date<=order.updatedAt.slice(0,10))
    .map(t=>({id:t.id,date:t.date}));
  return {status:candidates.length===0?"no_single_trade_match":candidates.length===1?"possible_match":"ambiguous",candidates};
}
export async function route(request,env,url,current,{json,bodyJson,sameOrigin}) {
  const user=current.userId, path=url.pathname.slice(base.length), get=request.method==="GET";
  if(get && path==="/reconciliation") {
    const id=url.searchParams.get("id");
    if(!textID(id)) fail("Invalid order ID.");
    const order=await stmt(env,"SELECT body FROM monitor_orders WHERE user_id=? AND id=?",user,id).first();
    if(!order) fail("Unknown order.",404);
    const portfolio=await stmt(env,"SELECT value FROM user_dashboard_data WHERE user_id=? AND key='portfolio'",user).first();
    return json(200,reconcileExecutions(JSON.parse(order.body),portfolio?JSON.parse(portfolio.value).trades:[]));
  }
  if(get && path==="/revisions") {
    const id=url.searchParams.get("id");
    if(!textID(id)) fail("Invalid order ID.");
    const history=await rows(stmt(env,"SELECT body FROM monitor_revisions WHERE user_id=? AND id=? ORDER BY stamp",user,id));
    return json(200,{revisions:history.map(r=>JSON.parse(r.body))});
  }
  if(get && path==="") {
    const [rules,events,orders,research]=await Promise.all([
      rows(stmt(env,"SELECT id,ticker,kind,threshold,seen FROM monitor_rules WHERE user_id=? ORDER BY ticker",user)),
      rows(stmt(env,"SELECT body FROM monitor_events WHERE user_id=? ORDER BY seq DESC LIMIT 100",user)),
      rows(stmt(env,"SELECT body FROM monitor_orders WHERE user_id=? ORDER BY stamp DESC",user)),
      stmt(env,"SELECT started_at FROM monitor_research_subscriptions WHERE user_id=?",user).first()]);
    const reports=orders.map(r=>JSON.parse(r.body));
    const reservedMinor=reports.reduce((sum,order)=>sum+order.reservedMinor,0);
    return json(200,{rules,events:events.map(r=>JSON.parse(r.body)),orders:reports,reservedMinor,pushConfigured:configured(env),researchAlerts:Boolean(research)});
  }
  if(request.method!=="POST" || !sameOrigin(request)) return json(403,{error:"A same-origin POST is required."});
  const b=await bodyJson(request,131072);
  if(!b || typeof b!=="object") fail("Expected an object.");
  if(path==="/rules") {
    if(!textID(b.id)||!symbol(b.ticker)||!["above","below","drawdown","concentration"].includes(b.kind)||
       !Number.isFinite(b.threshold)||b.threshold<=0||b.threshold>(["above","below"].includes(b.kind)?1e9:100)) fail("Invalid alert threshold.");
    const existing=await stmt(env,"SELECT * FROM monitor_rules WHERE user_id=? AND id=?",user,b.id).first();
    if(existing && (existing.kind!==b.kind||existing.ticker!==b.ticker||existing.threshold!==b.threshold)) fail("Rule ID already used.",409);
    if(!existing) {
      const saved=await stmt(env,`INSERT OR IGNORE INTO monitor_rules(user_id,id,kind,ticker,threshold)
        SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM monitor_rules WHERE user_id=?)<32`,user,b.id,b.kind,b.ticker,b.threshold,user).run();
      if(!saved.meta.changes) fail("Rule limit reached or rule changed concurrently.",409);
    }
  } else if(path==="/rules/remove") {
    if(!textID(b.id)) fail("Invalid rule ID.");
    await stmt(env,"DELETE FROM monitor_rules WHERE user_id=? AND id=?",user,b.id).run();
  } else if(path==="/orders/import") {
    if(!Array.isArray(b.orders)||!b.orders.length||b.orders.length>100) fail("Import 1–100 order reports at a time.");
    const seen=new Set(), batch=[];
    for(const raw of b.orders) {
      const order=normalizeOrder(raw);
      if(seen.has(order.id)) fail("Include one latest report per order.");
      seen.add(order.id);
      const old=await stmt(env,"SELECT body FROM monitor_orders WHERE user_id=? AND id=?",user,order.id).first();
      if(!revision(old && JSON.parse(old.body),order)) continue;
      const body=JSON.stringify(order);
      // The trigger enforces revision order inside the D1 batch if another importer wins the race.
      batch.push(stmt(env,`INSERT INTO monitor_orders VALUES(?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET
        stamp=excluded.stamp,body=excluded.body`,user,order.id,order.updatedAt,body));
      const aps={timestamp:Math.floor(Date.now()/1000),event:terminal.has(order.status)?"end":"update","content-state":order};
      batch.push(stmt(env,`INSERT OR REPLACE INTO monitor_delivery SELECT token,?,?,? FROM monitor_devices
        WHERE user_id=? AND order_id=?`,"order/"+order.id,JSON.stringify({aps}),Date.now()+3600000,user,order.id));
    }
    if(batch.length) {
      try {await env.DB.batch(batch);} catch(error){if(String(error).includes("order revision conflict")) fail("Concurrent order revision. Reload and retry.",409);throw error;}
    }
  } else if(path==="/research-alerts") {
    if (typeof b.enabled !== "boolean") fail("Choose whether to receive research alerts.");
    if (b.enabled) {
      if (!configured(env)) fail("Remote delivery is awaiting Apple push configuration.",503);
      await stmt(env,"INSERT OR IGNORE INTO monitor_research_subscriptions(user_id,started_at) VALUES (?,?)",
        user,new Date().toISOString()).run();
    } else {
      await env.DB.batch([
        stmt(env,"DELETE FROM monitor_research_subscriptions WHERE user_id=?",user),
        stmt(env,`DELETE FROM monitor_delivery WHERE event_key LIKE 'research/%'
          AND token IN (SELECT token FROM monitor_devices WHERE user_id=?)`,user)
      ]);
    }
  } else if(path==="/device") {
    if(!configured(env)) fail("Remote delivery is awaiting Apple push configuration.",503);
    if(typeof b.token!=="string" || !/^(?:[a-f0-9]{2}){16,256}$/.test(b.token)) fail("Invalid push token.");
    const order=b.orderId??"";
    if(order && (!textID(order)||!await stmt(env,"SELECT id FROM monitor_orders WHERE user_id=? AND id=?",user,order).first())) fail("Unknown order.",404);
    // Discard any deliveries from a previous account before rebinding the installation.
    await env.DB.batch([stmt(env,"DELETE FROM monitor_delivery WHERE token=? AND EXISTS(SELECT 1 FROM monitor_devices WHERE token=? AND user_id<>?)",b.token,b.token,user),
      stmt(env,"INSERT OR REPLACE INTO monitor_devices VALUES(?,?,?,?,?)",b.token,user,await sha(current.id),current.credentialId,order)]);
  } else return json(404,{error:"Unknown monitor route."});
  return json(200,{ok:true});
}
