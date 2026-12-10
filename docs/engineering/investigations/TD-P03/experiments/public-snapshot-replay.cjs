/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P03/experiments/public-snapshot-replay.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const test = require("node:test");

const now = Date.parse("2026-10-13T10:30:00Z");
const maxAge = 60_000;
const provider = "synthetic";
const keys = ["schema", "version", "provider", "observedAt", "publishedAt", "quotes"];

function fixture(version, age = 0) {
  return { schema: 1, version, provider, observedAt: now - age, publishedAt: now, quotes: [{ ticker: "PORT", price: 120.5 }] };
}

function encode(snapshot) {
  assert.deepEqual(Object.keys(snapshot).sort(), [...keys].sort());
  assert.equal(snapshot.schema, 1);
  assert.equal(snapshot.provider, provider);
  assert(Number.isSafeInteger(snapshot.version) && snapshot.version > 0);
  assert(Number.isSafeInteger(snapshot.observedAt) && Number.isSafeInteger(snapshot.publishedAt));
  assert(snapshot.observedAt <= snapshot.publishedAt && snapshot.publishedAt <= now);
  assert(Array.isArray(snapshot.quotes) && snapshot.quotes.length > 0);
  const tickers = new Set();
  for (const quote of snapshot.quotes) {
    assert.deepEqual(Object.keys(quote).sort(), ["price", "ticker"]);
    assert(typeof quote.ticker === "string" && /^[A-Z0-9.-]{1,12}$/.test(quote.ticker));
    assert(!tickers.has(quote.ticker));
    tickers.add(quote.ticker);
    assert(Number.isFinite(quote.price) && quote.price > 0);
  }
  return JSON.stringify({
    ...Object.fromEntries(keys.map(key => [key, snapshot[key]])),
    quotes: snapshot.quotes.map(({ ticker, price }) => ({ ticker, price })).sort((a, b) => a.ticker.localeCompare(b.ticker))
  });
}

function open(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE IF NOT EXISTS current_snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), payload TEXT NOT NULL)");
  const read = () => {
    const row = db.prepare("SELECT payload FROM current_snapshot WHERE id = 1").get();
    return row ? JSON.parse(row.payload) : null;
  };
  return {
    close: () => db.close(),
    read,
    publish(snapshot, interrupt = false) {
      const payload = encode(snapshot);
      db.exec("BEGIN IMMEDIATE");
      try {
        const previous = read();
        if (previous?.version === snapshot.version) {
          assert.equal(encode(previous), payload, "version conflict");
          db.exec("COMMIT");
          return "duplicate";
        }
        if (previous && (snapshot.version < previous.version || snapshot.observedAt < previous.observedAt)) {
          db.exec("COMMIT");
          return "regression";
        }
        db.prepare("INSERT OR REPLACE INTO current_snapshot VALUES (1, ?)").run(payload);
        if (interrupt) throw new Error("interrupted publication");
        db.exec("COMMIT");
        return "accepted";
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    view(clock) {
      const snapshot = read();
      return snapshot
        ? { status: clock - snapshot.observedAt > maxAge ? "stale" : "current", snapshot }
        : { status: "unavailable", snapshot: null };
    }
  };
}

function stores(t) {
  const group = [open(), open(), open()];
  t.after(() => group.forEach(store => store.close()));
  return group;
}

test("interrupted publication preserves the visible complete version", t => {
  const [publisher, ...consumers] = stores(t);
  publisher.publish(fixture(1));
  assert.throws(() => publisher.publish(fixture(2), true), /interrupted publication/);
  consumers.forEach(store => store.publish(publisher.read()));
  assert(consumers.every(store => store.read().version === 1));
});

test("outage after delivery makes retained data stale at the source age threshold", t => {
  const [, consumer] = stores(t);
  consumer.publish(fixture(1));
  assert.equal(consumer.view(now + maxAge).status, "current");
  const stale = consumer.view(now + maxAge + 1);
  assert.equal(stale.status, "stale");
  assert.equal(stale.snapshot.observedAt, now);
});

test("outage before delivery shows unavailable", t => {
  const [, consumer] = stores(t);
  assert.deepEqual(consumer.view(now), { status: "unavailable", snapshot: null });
});

test("duplicates and regressions preserve state; conflicting versions fail", t => {
  const [, consumer] = stores(t);
  consumer.publish(fixture(2));
  assert.equal(consumer.publish(fixture(2)), "duplicate");
  assert.equal(consumer.publish(fixture(1)), "regression");
  assert.equal(consumer.publish(fixture(3, 10)), "regression");
  assert.throws(() => consumer.publish({ ...fixture(2), quotes: [{ ticker: "PORT", price: 90 }] }), /version conflict/);
  assert.deepEqual(consumer.read(), fixture(2));
});

test("fresh publication time cannot make an old observation current", t => {
  const [, consumer] = stores(t);
  consumer.publish(fixture(1, maxAge + 1));
  assert.equal(consumer.view(now).status, "stale");
});

test("invalid schemas, private fields and incomplete payloads preserve accepted state", t => {
  const [, consumer] = stores(t);
  consumer.publish(fixture(1));
  for (const update of [{ schema: 2 }, { accountId: "synthetic-account" }, { quotes: [] }]) {
    assert.throws(() => consumer.publish({ ...fixture(2), ...update }));
  }
  assert.deepEqual(consumer.read(), fixture(1));
});

test("consumer restart preserves version, quote age and regression checks", () => {
  const dir = mkdtempSync(join(tmpdir(), "td-p03-replay-"));
  const path = join(dir, "consumer.sqlite");
  let consumer;
  try {
    consumer = open(path);
    consumer.publish(fixture(2, maxAge + 1));
    consumer.close();
    consumer = null;
    consumer = open(path);
    assert.equal(consumer.view(now).status, "stale");
    assert.equal(consumer.publish(fixture(1)), "regression");
    assert.equal(consumer.read().version, 2);
  } finally {
    consumer?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("independent consumers converge on the same version and digest", t => {
  const [publisher, ...consumers] = stores(t);
  publisher.publish(fixture(1));
  consumers.forEach(store => store.publish(publisher.read()));
  publisher.publish(fixture(2));
  assert(consumers.every(store => store.read().version === 1));
  consumers[0].publish(publisher.read());
  assert.deepEqual(consumers.map(store => store.read().version), [2, 1]);
  consumers[1].publish(publisher.read());
  const digest = value => createHash("sha256").update(encode(value)).digest("hex");
  for (const store of consumers) {
    assert.equal(digest(store.read()), digest(publisher.read()));
  }
});
