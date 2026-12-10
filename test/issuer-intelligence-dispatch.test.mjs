/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/issuer-intelligence-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";

const snapshotSQL = "SELECT value FROM app_meta WHERE key = ?";

function workerEnv(snapshot) {
  const queries = [];
  const DB = {
    prepare(sql) {
      assert.equal(sql, snapshotSQL, `Unexpected D1 query: ${sql}`);
      queries.push(sql);
      return {
        bind(key) {
          assert.equal(key, "issuer_intelligence_v1");
          return { first: async () => snapshot === null ? null : { value: JSON.stringify(snapshot) } };
        }
      };
    }
  };
  return { env: { DB }, queries };
}

test("public Worker issuer snapshot returns stored JSON without session lookup", async () => {
  const { default: worker } = await import("../worker.mjs");
  const snapshot = {
    version: 1,
    checkedAt: "2026-12-07T08:00:00.000Z",
    companies: [],
    marketSource: { provider: "synthetic-test" },
    breadth: null,
    activity: [],
    coverage: { monitored: 0, indexed: 0, retained: 0, unavailable: 0 }
  };
  const { env, queries } = workerEnv(snapshot);
  const response = await worker.fetch(new Request("https://portfolio.example/api/v1/issuer-intelligence"), env);

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.deepEqual(await response.json(), snapshot);
  assert.deepEqual(queries, [snapshotSQL]);
});

test("public Worker issuer snapshot reports an unindexed edition without session lookup", async () => {
  const { default: worker } = await import("../worker.mjs");
  const { env, queries } = workerEnv(null);
  const response = await worker.fetch(new Request("https://portfolio.example/api/v1/issuer-intelligence"), env);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Issuer indexing has not run yet." });
  assert.deepEqual(queries, [snapshotSQL]);
});

test("issuer snapshot methods other than GET fall through to anonymous API authentication", async () => {
  const { default: worker } = await import("../worker.mjs");
  const head = workerEnv(null);
  const headResponse = await worker.fetch(new Request("https://portfolio.example/api/v1/issuer-intelligence", { method: "HEAD" }), head.env);
  assert.equal(headResponse.status, 401);
  assert.deepEqual(head.queries, []);

  const post = workerEnv(null);
  const postResponse = await worker.fetch(new Request("https://portfolio.example/api/v1/issuer-intelligence", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{ malformed JSON"
  }), post.env);
  assert.equal(postResponse.status, 401);
  assert.deepEqual(await postResponse.json(), { error: "Sign in with a passkey to continue." });
  assert.deepEqual(post.queries, []);
});
