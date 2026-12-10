/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/email-quota-cleanup.test.mjs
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
import {pruneExpiredEmailLimits} from "../scripts/email-quota-cleanup.mjs";

function d1(db) {
  return {prepare(sql) { return {bind(...values) { return {run() { return {meta:{changes:Number(db.prepare(sql).run(...values).changes)}}; }}; }}; }};
}

test("quota cleanup prunes only expired hashes in bounded idempotent batches",async t=>{
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec(`CREATE TABLE email_send_limits (
    action TEXT NOT NULL, subject_hash TEXT NOT NULL, window_started_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL, PRIMARY KEY(action,subject_hash));`);
  db.exec(readFileSync(new URL("../migrations/0007_email_send_limits_expiry.sql",import.meta.url),"utf8"));
  const plan=db.prepare(`EXPLAIN QUERY PLAN SELECT action,subject_hash FROM email_send_limits
    WHERE window_started_at <= ? ORDER BY window_started_at LIMIT 500`).all(0);
  assert.ok(plan.some(row=>row.detail.includes("email_send_limits_window")),"expired-row selection should use the timestamp index");
  const insert=db.prepare("INSERT INTO email_send_limits VALUES (?,?,?,?)");
  const now=2_000_000_000_000, expired=now-60*60*1000-1;
  for(let i=0;i<505;i++) insert.run(i%2?"signup-email":"recovery-ip","expired-"+i,expired,4);
  insert.run("claim-email","exact-cutoff",now-60*60*1000,3);
  insert.run("signup-ip","current",now-30*60*1000,2);

  assert.equal(await pruneExpiredEmailLimits(d1(db),now),500);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_send_limits WHERE window_started_at < ?").get(now-60*60*1000).n,5);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_send_limits WHERE subject_hash='current'").get().n,1);
  assert.equal(await pruneExpiredEmailLimits(d1(db),now),6);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_send_limits").get().n,1);
  assert.equal(await pruneExpiredEmailLimits(d1(db),now),0);
});
