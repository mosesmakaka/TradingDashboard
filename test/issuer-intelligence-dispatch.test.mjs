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
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";

const { createServer } = serverModule;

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

function authenticatedWorkerEnv() {
  const queries = [];
  const sessionSQL = "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)";
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            first: async () => {
              queries.push({ sql, values });
              if (sql === sessionSQL) {
                return { user_id: "issuer-test-user", credential_id: "issuer-test-credential", expires_at: Date.now() + 60_000 };
              }
              return null;
            }
          };
        }
      };
    }
  };
  return { env: { DB }, queries };
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  server.setAllowedHosts(["127.0.0.1:" + port]);
  return "http://127.0.0.1:" + port;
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

test("authenticated unsupported issuer method returns matching Node and Worker 404 without reading issuer data", async t => {
  const directory = mkdtempSync(join(tmpdir(), "td-issuer-method-"));
  const setupToken = "issuer-method-parity-setup-token-0001";
  const server = createServer({
    dataDir: directory,
    env: { AUTH_SETUP_TOKEN: setupToken },
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "issuer-method-parity" }),
      verifyRegistrationResponse: async ({ response }) => ({
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: Buffer.from("issuer-method-key"), counter: 0 },
          userVerified: true,
          credentialDeviceType: "singleDevice",
          credentialBackedUp: false
        }
      })
    }
  });
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });
  const origin = await listen(server);
  const headers = { origin, "content-type": "application/json" };
  const optionsResponse = await fetch(origin + "/auth/register/options", {
    method: "POST", headers, body: JSON.stringify({ setupToken })
  });
  assert.equal(optionsResponse.status, 200);
  const options = await optionsResponse.json();
  const registrationResponse = await fetch(origin + "/auth/register/verify", {
    method: "POST",
    headers,
    body: JSON.stringify({
      attemptId: options.attemptId,
      response: { id: "issuer-method-test-key", response: { transports: [] } }
    })
  });
  assert.equal(registrationResponse.status, 200);
  const nodeCookie = registrationResponse.headers.get("set-cookie").split(";")[0];

  const nodeResponse = await fetch(origin + "/api/v1/issuer-intelligence", {
    method: "POST",
    headers: { ...headers, cookie: nodeCookie },
    body: "{ malformed JSON"
  });
  const workerState = authenticatedWorkerEnv();
  const workerResponse = await (await import("../worker.mjs")).default.fetch(
    new Request("https://portfolio.example/api/v1/issuer-intelligence", {
      method: "POST",
      headers: { cookie: "__Host-admin_session=issuer-worker-active-session", "content-type": "application/json" },
      body: "{ malformed JSON"
    }), workerState.env
  );

  const nodeBody = await nodeResponse.text();
  const workerBody = await workerResponse.text();
  assert.equal(nodeResponse.status, 404);
  assert.equal(nodeBody, JSON.stringify({ error: "Unknown endpoint." }));
  assert.equal(workerResponse.status, nodeResponse.status);
  assert.equal(workerBody, nodeBody);
  assert.equal(workerResponse.headers.get("content-type"), nodeResponse.headers.get("content-type"));
  assert.equal(workerResponse.headers.get("cache-control"), nodeResponse.headers.get("cache-control"));
  assert.deepEqual(workerState.queries.map(query => query.sql), [
    "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)"
  ]);
});
