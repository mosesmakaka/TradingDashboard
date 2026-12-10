/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-desk.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import { buildDesk, archiveEntry, deskView } from "../central-intelligence/desk.mjs";
import worker from "../central-intelligence/worker.mjs";
import { publishers } from "../central-intelligence/sources.mjs";

function edition(checkedAt, evidence = []) {
  const feeds = evidence.map(({ publisher, title, url, status = "indexed" }) => ({
    publisher, status, lastSuccessAt: checkedAt,
    articles: [{ title, url, publisher, category: "results", publishedAt: "2026-11-26T08:30:00Z", tickers: ["KCB"] }]
  }));
  return { checkedAt, companies: [], signals: [], brief: { status: "evidence-only" },
    news: { feeds, articles: feeds.flatMap(feed => feed.articles) },
    market: { status: "provider-unconfigured", report: { paired: 0, quoteDate: null } }
  };
}

const report = { publisher: "First desk", title: "KCB quarterly earnings rise on interest income",
  url: "https://news.example/q3" };
const update = { publisher: "Second desk", title: "KCB quarterly earnings rise on higher interest income",
  url: "https://markets.example/q3" };

test("desk retains a developing story, requires fresh distinct reporting and never re-fires the same alert", async () => {
  const baseline = await buildDesk(edition("2026-11-26T09:00:00Z", [report]), null, "full");
  assert.equal(baseline.alerts.length, 0);
  const syndicated = { ...update, title: report.title };
  const unconfirmed = await buildDesk(edition("2026-11-26T09:15:00Z", [report, syndicated]), baseline, "news");
  assert.equal(unconfirmed.alerts.length, 0);
  const later = await buildDesk(edition("2026-11-26T09:30:00Z", [report, update]), unconfirmed, "news");
  assert.equal(later.followUps.length, 1);
  assert.equal(later.followUps[0].id, baseline.followUps[0].id);
  assert.equal(later.sources.lastFullCheckAt, baseline.asOf);
  assert.equal(later.alerts.length, 1);
  const repeated = await buildDesk(edition("2026-11-26T09:45:00Z", [report, update]), later, "news");
  assert.deepEqual(repeated.alerts, later.alerts);
  const retained = await buildDesk(edition("2026-11-29T09:00:00Z"), repeated, "news");
  assert.equal(retained.followUps[0].status, "awaiting update");
  assert.equal(retained.alerts.length, 0);
});

test("watchlist, archive and scenario contracts retain source links without estimating returns", async () => {
  const current = edition("2026-11-26T09:00:00Z", [report]);
  const desk = await buildDesk(current, null, "full");
  const filtered = deskView(desk, new URLSearchParams("tickers=KCB,HFCB"));
  assert.equal(filtered.followUps[0].ticker, "KCB");
  assert.equal(filtered.scenarios[0].sourceURL, report.url);
  assert.equal(deskView(desk, new URLSearchParams("tickers=UNKNOWN")), null);
  assert.equal(deskView(desk, new URLSearchParams("tickers=SCOM")).followUps.length, 0);
  const historical = archiveEntry(desk, current.brief);
  assert.equal(historical.catalysts[0].sourceURL, report.url);
  assert.equal(historical.pulse.comparableSymbols, 0);
  const env = { DB: { prepare: sql => ({
    bind: () => ({ first: () => ({ value: JSON.stringify({ ...current, desk }) }) }),
    all: () => ({ results: sql.includes("research_days") ? [{ summary: JSON.stringify(historical) }] : [] })
  }) } };
  for (const path of ["/v1/desk?tickers=KCB", "/v1/inbox", "/v1/archive"]) {
    assert.equal((await worker.fetch(new Request("https://central.example" + path), env)).status, 200);
  }
  assert.equal((await worker.fetch(new Request("https://central.example/v1/desk?tickers=UNKNOWN"), env)).status, 400);
});

test("research alerts queue only for eligible opted-in devices and repeat polls do not replay them", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const { syncResearchAlerts } = await import("../scripts/research-notifications.mjs");
  const database = new DatabaseSync(":memory:");
  try {
    database.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT);
      CREATE TABLE credentials(id TEXT PRIMARY KEY,user_id TEXT);
      INSERT INTO users VALUES ('early','active'),('late','active'),('other','active');
      INSERT INTO credentials VALUES ('key-early','early'),('key-late','late'),('key-other','other');`);
    for (const migration of ["0003_order_monitor.sql", "0005_research_alerts.sql"]) {
      database.exec(readFileSync(new URL("../migrations/" + migration, import.meta.url), "utf8"));
    }
    database.exec(`INSERT INTO monitor_research_subscriptions VALUES
      ('early','2026-11-26T08:00:00.000Z'),('late','2026-11-26T09:45:00.000Z');`);
    for (const user of ["early", "late", "other"]) {
      database.prepare("INSERT INTO monitor_devices VALUES (?,?,?,?,?)").run(user, user, "session", "key-" + user, "");
    }
    const DB = {
      prepare(query) {
        const sql = database.prepare(query);
        const bound = (...args) => ({
          all: () => ({ results: sql.all(...args) }), first: () => sql.get(...args), run: () => sql.run(...args)
        });
        return { ...bound(), bind: bound };
      },
      batch(statements) {
        database.exec("BEGIN");
        try {
          statements.forEach(statement => statement.run());
          database.exec("COMMIT");
        } catch (error) {
          database.exec("ROLLBACK");
          throw error;
        }
      }
    };
    const environment = { DB, APNS_KEY_P8: "test", APNS_TEAM_ID: "test", APNS_KEY_ID: "test", APNS_ENV: "sandbox" };
    const alert = { id: "ab".repeat(16), ticker: "KCB", type: "results", headline: "KCB earnings release tracked",
      triggeredAt: "2026-11-26T09:30:00.000Z" };
    const fetcher = async () => Response.json({ alerts: [alert] });
    const now = Date.parse("2026-11-26T10:00:00Z");
    await syncResearchAlerts(environment, fetcher, now);
    const queue = database.prepare("SELECT token,payload FROM monitor_delivery").all();
    assert.deepEqual(queue.map(item => item.token), ["early"]);
    assert.equal(JSON.parse(queue[0].payload).researchAlert, alert.id);
    database.exec("DELETE FROM monitor_delivery");
    await syncResearchAlerts(environment, fetcher, now);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM monitor_delivery").get().count, 0);
  } finally {
    database.close();
  }
});

test("scheduled news edition retains unavailable upstream data and advances the archive without refreshing quotes", async t => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  database.exec(readFileSync(new URL("../central-intelligence/schema.sql", import.meta.url), "utf8"));
  const previous = edition("2026-11-26T09:00:00Z", [{ ...report, publisher: "Business Daily" }]);
  previous.desk = await buildDesk(previous, null, "full");
  database.prepare("INSERT INTO app_meta VALUES (?,?)").run("central-edition-v1", JSON.stringify(previous));
  const DB = {
    prepare(query) {
      const statement = database.prepare(query);
      return { bind: (...args) => ({ first: () => statement.get(...args), run: () => statement.run(...args) }) };
    },
    batch(statements) { statements.forEach(statement => statement.run()); }
  };
  const failedFeeds = t.mock.method(globalThis, "fetch", async () => { throw new Error("feed unavailable"); });
  const checkedAt = "2026-11-26T09:30:00.000Z";
  await worker.scheduled({ cron: "0,30,45 * * * *", scheduledTime: Date.parse(checkedAt) }, { DB });
  const result = JSON.parse(database.prepare("SELECT value FROM app_meta WHERE key=?").get("central-edition-v1").value);
  assert.equal(result.checkedAt, checkedAt);
  assert.equal(result.desk.sources.lastFullCheckAt, previous.checkedAt);
  assert.equal(result.news.feeds[0].status, "retained");
  assert.equal(result.news.articles[0].url, report.url);
  assert.equal(result.market.status, previous.market.status);
  assert.equal(database.prepare("SELECT checked_at FROM research_days").get().checked_at, checkedAt);
  assert.equal(database.prepare("SELECT value FROM app_meta WHERE key=?").get("central-collector-lease"), undefined);
  assert.equal(failedFeeds.mock.callCount(), publishers.length);
});
