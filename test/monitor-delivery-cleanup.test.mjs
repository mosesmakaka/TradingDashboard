/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/monitor-delivery-cleanup.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import test from "node:test";
import {pruneExpiredMonitorDeliveries} from "../scripts/monitor-delivery-cleanup.mjs";
import {deliver} from "../scripts/order-monitor.mjs";

function d1(db) {
  return {prepare(sql) { return {bind(...values) { return {run() { return {meta:{changes:Number(db.prepare(sql).run(...values).changes)}}; }}; }}; }};
}

test("expired monitor deliveries are pruned in bounded indexed batches even without APNs",async t=>{
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  for(const name of ["0001_initial","0002_multi_user","0003_order_monitor","0009_monitor_delivery_expiry"]){
    db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  }
  const insert=db.prepare("INSERT INTO monitor_delivery VALUES (?,?,?,?)");
  const now=Date.now();
  for(let i=0;i<505;i++) insert.run("device-"+i,"expired-"+i,"{}",now-1);
  insert.run("device-current","current","{}",now+60_000);
  const plan=db.prepare(`EXPLAIN QUERY PLAN SELECT token,event_key FROM monitor_delivery
    WHERE expires<=? ORDER BY expires LIMIT 500`).all(now);
  assert.ok(plan.some(row=>row.detail.includes("monitor_delivery_expiry")),"expired-row selection should use the timestamp index");

  assert.equal(await pruneExpiredMonitorDeliveries(d1(db),now),500);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE expires<=?").get(now).count,5);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE event_key='current'").get().count,1);

  assert.equal(await deliver({DB:d1(db)}),undefined,"cleanup should run before the unconfigured-APNs early return");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE expires<=?").get(now).count,0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM monitor_delivery WHERE event_key='current'").get().count,1);
  assert.equal(await pruneExpiredMonitorDeliveries(d1(db),now),0);
  assert.equal(await deliver({DB:{prepare(){throw new Error("synthetic cleanup failure");}}}),undefined,
    "cleanup failure must not block the unconfigured-delivery path");
});
