/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-collector.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { collectionHealth, collectionPlan } from "../central-intelligence/collector.mjs";
import worker, { refreshEdition } from "../central-intelligence/worker.mjs";

const at = time => new Date("2026-11-26T" + time + ":00.000Z");
const schema = readFileSync(new URL("../central-intelligence/schema.sql", import.meta.url), "utf8");
const noFetch = async () => { throw new Error("Source offline"); };

function databaseFor(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(schema);
  const outages = { archive: false, issuer: false, publish: false };
  const DB = {
    prepare(sql) {
      if (outages.archive && sql.includes("GLOB 'nse-day/")) throw new Error("Archive read failed");
      const statement = sqlite.prepare(sql);
      return { all: () => ({ results: statement.all() }), bind(...args) {
        if (outages.issuer && args[0] === "issuer_intelligence_v1") throw new Error("Index unavailable");
        return { first: () => statement.get(...args), run: () => statement.run(...args) };
      } };
    },
    batch(statements) {
      if (outages.publish) throw new Error("Publication unavailable");
      sqlite.exec("BEGIN");
      try {
        statements.forEach(statement => statement.run());
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  return { sqlite, outages, env: { DB }, readEdition: () =>
    JSON.parse(sqlite.prepare("SELECT value FROM app_meta WHERE key = 'central-edition-v1'").get().value) };
}

test("a missed hourly check recovers on the next news tick and subsequent ticks stay lightweight", async t => {
  const { env, readEdition } = databaseFor(t);
  t.mock.method(globalThis, "fetch", noFetch);
  const scheduled = (cron, time) => worker.scheduled({ cron, scheduledTime: at(time).getTime() }, env);
  await scheduled("15 * * * *", "08:15");
  await scheduled("0,30,45 * * * *", "09:00");
  assert.equal(readEdition().collection.mode, "news");
  await scheduled("0,30,45 * * * *", "09:30");
  const edition = readEdition();
  assert.equal(edition.collection.catchUp, true);
  assert.equal(edition.collection.lastCompleteFullAt, at("09:30").toISOString());
  const delayed = collectionHealth(edition, at("11:00").getTime());
  assert.deepEqual(delayed.overdue, ["news", "full"]);
  await scheduled("0,30,45 * * * *", "09:45");
  assert.equal(readEdition().collection.mode, "news");
  assert.equal(collectionHealth(readEdition(), at("09:50").getTime()).state, "partial");
  const fetched = await worker.fetch(new Request("https://research.example/v1/status"), env);
  assert.equal(fetched.headers.get("cache-control"), "no-store");
  assert.equal((await fetched.json()).collection.lastCompleteFullAt, edition.checkedAt);
});

test("a partial full collection retains dated quotes and filings while publishing new RSS, then recovers", async t => {
  const { env, sqlite, outages, readEdition } = databaseFor(t);
  const baseline = await refreshEdition(env, noFetch, at("08:15"));
  const filing = { title: "KCB annual report", url: "https://www.kcbgroup.com/report", firstIndexedAt: baseline.checkedAt };
  const kcb = baseline.companies.find(item => item.ticker === "KCB");
  Object.assign(kcb, { lastSuccessAt: baseline.checkedAt, documents: [filing], status: "indexed" });
  const report = { ...baseline.market.report, quoteDate: "2026-11-25", previousDate: "2026-11-24" };
  baseline.market.report = report;
  sqlite.prepare("UPDATE app_meta SET value=? WHERE key='central-edition-v1'").run(JSON.stringify(baseline));
  outages.archive = outages.issuer = true;
  const feed = async url => {
    if (!String(url).includes("businessdailyafrica.com")) return noFetch();
    return new Response('<rss><item><title>Safaricom releases results</title><link>https://www.businessdailyafrica.com/results</link><pubDate>Thu, 26 Nov 2026 09:00:00 GMT</pubDate></item></rss>');
  };
  const partial = await refreshEdition(env, feed, at("09:15"));
  assert.equal(partial.news.articles[0].title, "Safaricom releases results");
  assert.equal(partial.market.status, "retained");
  assert.deepEqual(partial.market.report, report);
  const retained = partial.companies.find(item => item.ticker === "KCB");
  assert.equal(retained.status, "stale");
  assert.equal(retained.lastSuccessAt, baseline.checkedAt);
  assert.deepEqual(retained.documents, [filing]);
  assert.equal(partial.collection.lastCompleteFullAt, baseline.checkedAt);
  assert.deepEqual(partial.collection.lastFullIssues, ["quote-archive", "issuer-index"]);
  assert.equal(collectionPlan(partial, "news", at("09:30").getTime()).mode, "news");
  const news = await refreshEdition(env, feed, at("09:30"), "news");
  assert.deepEqual(news.collection.lastFullIssues, partial.collection.lastFullIssues);
  outages.archive = outages.issuer = false;
  const recovered = await refreshEdition(env, feed, at("09:45"), "news");
  assert.deepEqual(recovered.collection, { mode: "full", catchUp: true, lastFullIssues: [], lastCompleteFullAt: recovered.checkedAt });
  assert.equal(readEdition().checkedAt, at("09:45").toISOString());
});

test("failed edition publication leaves the last good edition intact and releases the collector lease", async t => {
  const { env, sqlite, outages, readEdition } = databaseFor(t);
  t.mock.method(globalThis, "fetch", noFetch);
  const baseline = await refreshEdition(env, noFetch, at("08:15"));
  outages.publish = true;
  await assert.rejects(worker.scheduled({ cron: "15 * * * *", scheduledTime: at("09:15").getTime() }, env), /Publication unavailable/);
  assert.equal(readEdition().checkedAt, baseline.checkedAt);
  assert.equal(sqlite.prepare("SELECT value FROM app_meta WHERE key='central-collector-lease'").get(), undefined);
  outages.publish = false;
  await worker.scheduled({ cron: "0,30,45 * * * *", scheduledTime: at("09:30").getTime() }, env);
  assert.equal(readEdition().collection.catchUp, true);
});
