import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const token = "research-parity-dispatch-session";
const origin = "https://portfolio.example";
const endpoint = "/api/v1/research/order-preview";
const invalidInput = {
  ticker: "SCOM",
  side: "buy",
  quantity: 10,
  price: 20,
  feePct: 1.6,
  accountId: "must-not-be-accepted"
};

function d1(sqlite, queries) {
  return {
    prepare(sql) {
      queries.push(sql);
      const statement = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        first() { return statement.get(...values) ?? null; },
        all() { return { results: statement.all(...values) }; },
        run() { return { meta: { changes: Number(statement.run(...values).changes) } }; }
      };
    }
  };
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.setAllowedHosts(["127.0.0.1:" + port]);
      resolve(port);
    });
  });
}

function mockWebAuthn() {
  return {
    generateRegistrationOptions: async () => ({ challenge: "research-parity-dispatch-challenge" }),
    verifyRegistrationResponse: async ({ response }) => ({
      verified: true,
      registrationInfo: {
        credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
        userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
      }
    })
  };
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

test("Node and Worker reject unknown research input before loading tenant data", async t => {
  const directory = mkdtempSync(join(tmpdir(), "research-parity-dispatch-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "research-parity-setup-token-123456" },
    dataDir: directory,
    webauthn: mockWebAuthn()
  });
  const port = await listen(server);
  const nodeOrigin = "http://127.0.0.1:" + port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const setupOptions = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "research-parity-setup-token-123456" })
  }).then(response => response.json());
  const registration = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: setupOptions.attemptId, response: { id: "research-parity-key" } })
  });
  assert.equal(registration.status, 200);
  const nodeCookie = registration.headers.get("set-cookie").split(";")[0];

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Research fixture', '2026-12-10', 'singleDevice', 0, ?)")
    .run("research-parity-key", "legacy-owner");
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)")
    .run(createHash("sha256").update(token).digest("hex"), "research-parity-key", Date.now() + 60_000, "legacy-owner");
  const queries = [];
  const env = { DB: d1(sqlite, queries) };

  const tenantFileReads = [];
  const originalReadFileSync = fs.readFileSync;
  let nodeResponse;
  fs.readFileSync = function (file, ...args) {
    if (["portfolio.json", "prices.json"].includes(String(file).split(/[\\/]/).at(-1))) { tenantFileReads.push(String(file)); }
    return originalReadFileSync.call(this, file, ...args);
  };
  try {
    nodeResponse = await fetch(nodeOrigin + endpoint, {
      method: "POST",
      headers: { origin: nodeOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(invalidInput)
    });
  } finally {
    fs.readFileSync = originalReadFileSync;
  }
  const workerResponse = await worker.fetch(new Request(origin + endpoint, {
    method: "POST",
    headers: { origin, cookie: "__Host-admin_session=" + token, "content-type": "application/json" },
    body: JSON.stringify(invalidInput)
  }), env);
  const nodeResult = await responseResult(nodeResponse);
  const workerResult = await responseResult(workerResponse);

  assert.deepEqual(workerResult, nodeResult);
  assert.deepEqual(nodeResult, { status: 400, body: { error: "Unexpected input field." } });
  assert.deepEqual(tenantFileReads, [], "Node must reject before reading tenant portfolio or price files");
  assert.deepEqual(queries, [
    "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)"
  ], "validation must happen before tenant portfolio or price queries");
});
