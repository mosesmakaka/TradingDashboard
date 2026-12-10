/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P03/experiments/market-refresh.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const market = require("../../../../../scripts/market-data");

function wrap(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first() { return statement.get(...args) || null; },
        run() { return { meta: statement.run(...args) }; },
        all() { return { results: statement.all(...args) }; }
      };
    }
  };
}

async function run(storeCount) {
  const stores = Array.from({ length: storeCount }, () => new DatabaseSync(":memory:"));
  let calls = 0;
  try {
    for (const db of stores) {
      db.exec("CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    }
    const asOf = "2026-10-13T10:30:00Z";
    const envs = Array.from({ length: 8 }, (_, i) => ({
      DB: wrap(stores[i % storeCount]),
      MANSA_API_KEY: "synthetic-only"
    }));
    const pulse = () => Promise.all(envs.map(env => market.captureMarketDay({
      env,
      now: () => Date.parse(asOf),
      fetchImpl: async () => {
        calls++;
        await new Promise(resolve => setTimeout(resolve, 75));
        return {
          ok: true,
          json: async () => ({ success: true, updated_at: asOf, data: [{ ticker: "PORT", price: 120.5 }] })
        };
      }
    })));
    const cold = await pulse();
    const coldProviderCalls = calls;
    assert.equal(coldProviderCalls, storeCount);
    assert.equal(cold.filter(result => !result.cacheHit).length, storeCount);

    const warm = await pulse();
    assert.equal(calls, coldProviderCalls);
    assert(warm.every(result => result.cacheHit));

    const archives = await Promise.all(stores.map(db =>
      market.withMarketHistory({ DB: wrap(db) }, { snapshots: [] })
    ));
    for (const archive of archives) {
      assert.equal(archive.snapshots.length, 1);
      assert.equal(Date.parse(archive.snapshots[0].asOf), Date.parse(asOf));
    }
    console.log(JSON.stringify({
      stores: storeCount,
      refreshesPerBurst: envs.length,
      coldProviderCalls,
      coldCacheHits: cold.filter(result => result.cacheHit).length,
      warmAdditionalProviderCalls: calls - coldProviderCalls,
      archiveRowsPerStore: archives.map(archive => archive.snapshots.length)
    }));
  } finally {
    for (const db of stores) db.close();
  }
}

(async () => {
  await run(1);
  await run(2);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
