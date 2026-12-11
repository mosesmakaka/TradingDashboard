/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/registration-enrollment-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const userId = "enrollment-race-user";
const email = "enrollment-race@example.test";
const enrollmentToken = "one-signup-enrollment-grant";
const origin = "https://portfolio.example";
const tokenHash = value => createHash("sha256").update(value).digest("hex");

function cbor(value) {
  const head = (major, length) => {
    if (length < 24) return Buffer.from([(major << 5) | length]);
    if (length < 256) return Buffer.from([(major << 5) | 24, length]);
    if (length < 65536) return Buffer.from([(major << 5) | 25, length >> 8, length & 255]);
    throw new Error("Synthetic attestation value is too large");
  };
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (value && typeof value === "object") {
    const entries = value instanceof Map ? [...value] : Object.entries(value);
    return Buffer.concat([head(5, entries.length), ...entries.flatMap(([key, item]) => [cbor(key), cbor(item)])]);
  }
  throw new Error("Unsupported synthetic attestation value");
}

function syntheticRegistration(challenge, ceremonyOrigin, rpId) {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const credentialId = randomBytes(24);
  const coseKey = cbor(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]
  ]));
  const authData = Buffer.concat([
    createHash("sha256").update(rpId).digest(), Buffer.from([0x45]), Buffer.from([0, 0, 0, 0]),
    Buffer.alloc(16), Buffer.from([credentialId.length >> 8, credentialId.length & 255]), credentialId, coseKey
  ]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin: ceremonyOrigin, crossOrigin: false }));
  const attestationObject = cbor({ fmt: "none", attStmt: new Map(), authData });
  return {
    id: credentialId.toString("base64url"), rawId: credentialId.toString("base64url"), type: "public-key",
    response: {
      clientDataJSON: clientDataJSON.toString("base64url"), attestationObject: attestationObject.toString("base64url"),
      transports: ["internal"]
    }, clientExtensionResults: {}
  };
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${port}`]);
      resolve(port);
    });
  });
}

async function nodeJson(response) {
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test("Node and Worker align when one signup enrollment grant backs two registration ceremonies", async t => {
  const directory = mkdtempSync(join(tmpdir(), "enrollment-race-"));
  const authFile = join(directory, "auth.json");
  const nodeState = {
    users: [{ id: userId, email, displayName: "Enrollment fixture", status: "active" }],
    credentials: [], invites: [],
    emailTokens: [{
      hash: tokenHash(enrollmentToken), purpose: "enroll", userId, email,
      expiresAt: Date.now() + 60_000, createdAt: Date.now()
    }]
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  let nodeChallenge = 0;
  const nodeServer = createServer({
    dataDir: directory,
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: `enrollment-node-${++nodeChallenge}` }),
      verifyRegistrationResponse: async ({ response }) => ({
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: Buffer.from("synthetic-public-key"), counter: 0 },
          userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
        }
      })
    }
  });
  const port = await listen(nodeServer);
  t.after(async () => {
    await new Promise(resolve => nodeServer.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });
  const nodePost = (pathname, body) => fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: "POST",
    headers: { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const nodeOptionsResponses = await Promise.all([
    nodePost("/auth/register/options", { enrollmentToken }),
    nodePost("/auth/register/options", { enrollmentToken })
  ]);
  const nodeOptions = await Promise.all(nodeOptionsResponses.map(nodeJson));
  assert.ok(nodeOptions.every(result => result.status === 200));
  const nodeFirst = await nodeJson(await nodePost("/auth/register/verify", {
    attemptId: nodeOptions[0].body.attemptId, response: { id: "node-enrolled-key-a" }
  }));
  const nodeSecond = await nodeJson(await nodePost("/auth/register/verify", {
    attemptId: nodeOptions[1].body.attemptId, response: { id: "node-enrolled-key-b" }
  }));
  assert.equal(nodeFirst.status, 200);
  assert.ok(nodeFirst.headers.get("set-cookie"));

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(userId, email, "Enrollment fixture", new Date().toISOString());
  sqlite.prepare(`INSERT INTO email_tokens
    (token_hash, purpose, user_id, email, display_name, expires_at, created_at)
    VALUES (?, 'enroll', ?, ?, '', ?, ?)`)
    .run(tokenHash(enrollmentToken), userId, email, Date.now() + 60_000, Date.now());
  const DB = {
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
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const workerPost = (pathname, body) => worker.fetch(new Request(origin + pathname, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
  }), { DB });
  const workerOptionsResponses = await Promise.all([
    workerPost("/auth/register/options", { enrollmentToken }),
    workerPost("/auth/register/options", { enrollmentToken })
  ]);
  const workerOptions = await Promise.all(workerOptionsResponses.map(async response => ({
    status: response.status, body: await response.json()
  })));
  assert.ok(workerOptions.every(result => result.status === 200));
  const workerFirst = await workerPost("/auth/register/verify", {
    attemptId: workerOptions[0].body.attemptId,
    response: syntheticRegistration(workerOptions[0].body.options.challenge, origin, "portfolio.example")
  });
  const workerFirstResult = { status: workerFirst.status, headers: workerFirst.headers, body: await workerFirst.json() };
  const workerSecond = await workerPost("/auth/register/verify", {
    attemptId: workerOptions[1].body.attemptId,
    response: syntheticRegistration(workerOptions[1].body.options.challenge, origin, "portfolio.example")
  });
  const workerSecondResult = { status: workerSecond.status, headers: workerSecond.headers, body: await workerSecond.json() };

  assert.equal(workerFirstResult.status, 200);
  assert.ok(workerFirstResult.headers.get("set-cookie"));
  assert.equal(nodeSecond.status, workerSecondResult.status);
  assert.deepEqual(nodeSecond.body, workerSecondResult.body);
  assert.equal(nodeSecond.status, 403);
  assert.deepEqual(nodeSecond.body, { error: "The account verification or recovery has expired. Start again." });
  assert.equal(nodeSecond.headers.get("set-cookie"), null);
  assert.equal(workerSecondResult.headers.get("set-cookie"), null);
  const persistedNodeState = JSON.parse(readFileSync(authFile, "utf8"));
  assert.equal(persistedNodeState.credentials.length, 1);
  assert.equal(persistedNodeState.emailTokens.filter(item => item.purpose === "enroll").length, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE user_id = ?").get(userId).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = ? AND purpose = 'enroll'").get(userId).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?").get(userId).total, 1);
});
