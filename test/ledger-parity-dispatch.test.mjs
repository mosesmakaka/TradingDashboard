import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const appOrigin = "https://portfolio.example";
const sessionToken = "ledger-parity-worker-session";
const initialPortfolio = { account: { name: "Ledger parity", currency: "KES", cash: 0 }, trades: [] };
const initialPrices = { stocks: {}, snapshots: [] };
const migrationDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const opening = {
  id: "opening-ledger-parity", type: "opening", date: "2026-10-01",
  cashMinor: 125000, holdings: { ABSA: 12, KCB: 5 }
};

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

function createWorkerDB(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sql.exec(readFileSync(join(migrationDir, migration + ".sql"), "utf8"));
  }
  const hash = value => createHash("sha256").update(value).digest("hex");
  sql.prepare("INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id) VALUES (?, ?, 0, '[]', 'Ledger parity', 'today', 'singleDevice', 0, 'legacy-owner')")
    .run("ledger-parity-credential", "synthetic-key");
  sql.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, 'legacy-owner')")
    .run(hash(sessionToken), "ledger-parity-credential", Date.now() + 60_000);
  return {
    prepare(query) {
      return { bind(...values) {
        const statement = sql.prepare(query);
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
  };
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

test("paired Node and Worker ledger writes preserve response and persistence contracts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "ledger-parity-"));
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "ledger-parity-setup-token-long-enough-123" },
    dataDir: directory,
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "ledger-parity" }),
      verifyRegistrationResponse: async ({ response }) => ({
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: Buffer.from("synthetic-key"), counter: 0, transports: [] },
          userVerified: true, credentialDeviceType: "singleDevice", credentialBackedUp: false
        }
      })
    }
  });
  const port = await listen(server);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });
  writeFileSync(join(directory, "portfolio.json"), JSON.stringify(initialPortfolio));
  writeFileSync(join(directory, "prices.json"), JSON.stringify(initialPrices));

  const workerDB = createWorkerDB(t);
  const env = {
    DB: workerDB,
    ASSETS: { fetch: async request => {
      const pathname = new URL(request.url).pathname;
      if (pathname === "/data/portfolio.json") return Response.json(initialPortfolio);
      if (pathname === "/data/prices.json") return Response.json(initialPrices);
      return new Response("Not found", { status: 404 });
    } }
  };
  const workerCookie = "__Host-admin_session=" + sessionToken;
  const workerCall = async (path, method = "GET", body, requestOrigin = appOrigin) => {
    const response = await worker.fetch(new Request(appOrigin + path, {
      method,
      headers: {
        origin: requestOrigin,
        cookie: workerCookie,
        ...(body !== undefined ? { "content-type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    }), env);
    return responseResult(response);
  };

  const nodeOrigin = `http://127.0.0.1:${port}`;
  const options = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "ledger-parity-setup-token-long-enough-123" })
  }).then(response => response.json());
  const registered = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST", headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: options.attemptId, response: { id: "ledger-parity-key" } })
  });
  assert.equal(registered.status, 200);
  const nodeCookie = registered.headers.get("set-cookie").split(";")[0];

  const nodeCall = async (path, method = "GET", body, requestOrigin = nodeOrigin) => {
    const response = await fetch(`${nodeOrigin}${path}`, {
      method,
      headers: {
        origin: requestOrigin,
        cookie: nodeCookie,
        ...(body !== undefined ? { "content-type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
    });
    return responseResult(response);
  };

  const path = "/api/v1/ledger/entries";
  const [nodeEmpty, workerEmpty] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.equal(nodeEmpty.status, 200);
  assert.deepEqual(workerEmpty, nodeEmpty);
  assert.deepEqual(nodeEmpty.body.entries, []);

  const [nodeCreate, workerCreate] = await Promise.all([
    nodeCall(path, "POST", opening), workerCall(path, "POST", opening)
  ]);
  assert.equal(nodeCreate.status, 201);
  assert.deepEqual(workerCreate, nodeCreate);
  assert.deepEqual(nodeCreate.body, { created: true, entry: opening });

  const [nodeRetry, workerRetry] = await Promise.all([
    nodeCall(path, "POST", opening), workerCall(path, "POST", opening)
  ]);
  assert.equal(nodeRetry.status, 200);
  assert.deepEqual(workerRetry, nodeRetry);
  assert.deepEqual(nodeRetry.body, { created: false, entry: opening });

  const changed = { ...opening, cashMinor: opening.cashMinor + 1 };
  const [nodeConflict, workerConflict] = await Promise.all([
    nodeCall(path, "POST", changed), workerCall(path, "POST", changed)
  ]);
  assert.equal(nodeConflict.status, 409);
  assert.deepEqual(workerConflict, nodeConflict);
  const [nodeFinal, workerFinal] = await Promise.all([nodeCall(path), workerCall(path)]);
  assert.deepEqual(nodeFinal, workerFinal);
  assert.deepEqual(nodeFinal.body.entries, [opening], "conflicting retries must not mutate the ledger");

  const [nodeDenied, workerDenied] = await Promise.all([
    nodeCall(path, "POST", "{", "https://attacker.example"),
    workerCall(path, "POST", "{", "https://attacker.example")
  ]);
  assert.equal(nodeDenied.status, 403);
  assert.deepEqual(workerDenied, nodeDenied);
  assert.deepEqual((await nodeCall(path)).body.entries, [opening]);
  assert.deepEqual((await workerCall(path)).body.entries, [opening]);
});
