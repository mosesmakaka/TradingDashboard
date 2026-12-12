/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/auth-unknown-route-parity.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const origin = "https://portfolio.example";
const userId = "auth-unknown-route-fixture";
const credentialId = "auth-unknown-route-key";
const sessionToken = "auth-unknown-route-session";
const unknownPath = "/auth/unknown-non-mobile-fixture";

function nodeRequest(server, pathname, { body, cookie, requestOrigin } = {}) {
  return new Promise((resolve, reject) => {
    const encoded = body === undefined ? undefined : JSON.stringify(body);
    const headers = { host: "portfolio.example" };
    if (encoded !== undefined) {
      headers["content-type"] = "application/json";
      headers["content-length"] = Buffer.byteLength(encoded);
    }
    if (cookie) { headers.cookie = cookie; }
    if (requestOrigin) { headers.origin = requestOrigin; }
    const request = Readable.from(encoded === undefined ? [] : [Buffer.from(encoded)]);
    Object.assign(request, {
      method: "POST", url: pathname, headers,
      socket: { remoteAddress: "127.0.0.1" }
    });
    const responseHeaders = {};
    const response = {
      headersSent: false,
      setHeader(name, value) { responseHeaders[name.toLowerCase()] = value; },
      writeHead(status, headersToAdd = {}) {
        this.status = status;
        this.headersSent = true;
        Object.assign(responseHeaders, Object.fromEntries(Object.entries(headersToAdd).map(([name, value]) => [name.toLowerCase(), value])));
      },
      end(value = "") {
        try {
          resolve({ status: this.status, headers: responseHeaders, body: value ? JSON.parse(String(value)) : null });
        } catch (error) { reject(error); }
      },
      destroy(error) { reject(error || new Error("Node auth handler destroyed the response.")); }
    };
    const handler = server.listeners("request")[0];
    Promise.resolve(handler(request, response)).catch(reject);
  });
}

function workerEnvironment(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(userId, "auth-unknown-route@example.test", "Unknown route fixture", new Date().toISOString());
  sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, ?, 0, '[]', 'Fixture key', ?, 'singleDevice', 0, ?)`)
    .run(credentialId, Buffer.from("synthetic-key").toString("base64url"), new Date().toISOString(), userId);
  const hash = value => createHash("sha256").update(value).digest("hex");
  sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)")
    .run(hash(sessionToken), credentialId, Date.now() + 60_000, userId);
  return {
    DB: {
      prepare(query) {
        return { bind(...values) {
          const statement = sqlite.prepare(query);
          return {
            first: () => statement.get(...values) ?? null,
            all: () => ({ results: statement.all(...values) }),
            run: () => {
              const result = statement.run(...values);
              return { meta: { changes: result.changes } };
            }
          };
        } };
      }
    }
  };
}

async function workerRequest(env, pathname, { body, cookie, requestOrigin } = {}) {
  const headers = {};
  if (cookie) { headers.cookie = `__Host-admin_session=${cookie}`; }
  if (body !== undefined) { headers["content-type"] = "application/json"; }
  if (requestOrigin) { headers.origin = requestOrigin; }
  const response = await worker.fetch(new Request(origin + pathname, { method: "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test("unknown non-mobile auth POSTs return the same 404 before session admission", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-unknown-route-"));
  const authFile = join(directory, "auth.json");
  writeFileSync(authFile, JSON.stringify({
    users: [{ id: userId, email: "auth-unknown-route@example.test", displayName: "Unknown route fixture", status: "active" }],
    credentials: [{ id: credentialId, userId, publicKey: Buffer.from("synthetic-key").toString("base64url"), counter: 0, transports: [] }],
    invites: [], emailTokens: []
  }));
  const server = createServer({
    dataDir: directory,
    env: { NODE_ENV: "production", APP_ORIGIN: origin },
    webauthn: {
      generateAuthenticationOptions: async () => ({ challenge: "auth-unknown-route-challenge" }),
      verifyAuthenticationResponse: async () => ({ verified: true, authenticationInfo: { userVerified: true, newCounter: 1 } })
    }
  });
  server.setAllowedHosts(["portfolio.example"]);
  const env = workerEnvironment(t);
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const loginOptions = await nodeRequest(server, "/auth/login/options", {
    body: { email: "auth-unknown-route@example.test" }, requestOrigin: origin
  });
  assert.equal(loginOptions.status, 200);
  const login = await nodeRequest(server, "/auth/login/verify", {
    body: { attemptId: loginOptions.body.attemptId, response: { id: credentialId } }, requestOrigin: origin
  });
  assert.equal(login.status, 200);
  const nodeCookie = login.headers["set-cookie"].split(";")[0];
  assert.match(nodeCookie, /^__Host-admin_session=.+$/, "successful Node sign-in must return its session cookie");

  const nodeAnonymousWithoutOrigin = await nodeRequest(server, unknownPath);
  const workerAnonymousWithoutOrigin = await workerRequest(env, unknownPath);
  const notFound = { status: 404, body: { error: "Unknown authentication endpoint." } };
  assert.deepEqual({ status: nodeAnonymousWithoutOrigin.status, body: nodeAnonymousWithoutOrigin.body }, notFound);
  assert.deepEqual({ status: workerAnonymousWithoutOrigin.status, body: workerAnonymousWithoutOrigin.body }, notFound);

  const nodeAnonymousCrossOrigin = await nodeRequest(server, unknownPath, { requestOrigin: "https://attacker.example" });
  const workerAnonymousCrossOrigin = await workerRequest(env, unknownPath, { requestOrigin: "https://attacker.example" });
  assert.deepEqual({ status: nodeAnonymousCrossOrigin.status, body: nodeAnonymousCrossOrigin.body }, notFound);
  assert.deepEqual({ status: workerAnonymousCrossOrigin.status, body: workerAnonymousCrossOrigin.body }, notFound);

  const nodeKnownCrossOrigin = await nodeRequest(server, "/auth/login/options", {
    body: { email: "auth-unknown-route@example.test" }, requestOrigin: "https://attacker.example"
  });
  const workerKnownCrossOrigin = await workerRequest(env, "/auth/login/options", {
    requestOrigin: "https://attacker.example", body: { email: "auth-unknown-route@example.test" }
  });
  const forbidden = { status: 403, body: { error: "Request origin not allowed." } };
  assert.deepEqual({ status: nodeKnownCrossOrigin.status, body: nodeKnownCrossOrigin.body }, forbidden);
  assert.deepEqual({ status: workerKnownCrossOrigin.status, body: workerKnownCrossOrigin.body }, forbidden);

  const [nodeAuthenticated, workerAuthenticated] = await Promise.all([
    nodeRequest(server, unknownPath, { cookie: nodeCookie }),
    workerRequest(env, unknownPath, { cookie: sessionToken })
  ]);
  assert.deepEqual({ status: nodeAuthenticated.status, body: nodeAuthenticated.body }, notFound);
  assert.deepEqual({ status: workerAuthenticated.status, body: workerAuthenticated.body }, notFound);
});
