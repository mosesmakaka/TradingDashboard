/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/private-document-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const publicOrigin = "https://portfolio.example";
const documentId = "private-cross-tenant-fixture";
const encryptedBytes = Buffer.from("synthetic-encrypted-statement-bytes").toString("base64");
const upload = {
  documentId,
  sourceType: "broker_statement",
  encryptedBytes,
  consent: true,
  title: "Synthetic encrypted fixture"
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

function createWorkerEnvironment(t) {
  const sqlite = new DatabaseSync(":memory:");
  const statements = [];
  let failDocumentInsert = false;
  let failDocumentFinalization = false;
  let failDocumentObjectDelete = false;
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts", "0006_private_documents"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  sqlite.exec("INSERT INTO users (id, display_name, status, created_at) VALUES ('private-user-b', 'Private fixture B', 'active', '2026-12-10')");
  const insertCredential = sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Private fixture', '2026-12-10', 'singleDevice', 0, ?)");
  insertCredential.run("private-key-a", "legacy-owner");
  insertCredential.run("private-key-b", "private-user-b");
  const insertSession = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)");
  const hash = value => createHash("sha256").update(value).digest("hex");
  insertSession.run(hash("private-session-a"), "private-key-a", Date.now() + 60_000, "legacy-owner");
  insertSession.run(hash("private-session-b"), "private-key-b", Date.now() + 60_000, "private-user-b");

  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => {
            if (failDocumentInsert && query.startsWith("INSERT INTO documents")) {
              throw new Error("Injected private document metadata insert failure");
            }
            if (failDocumentFinalization && query.startsWith("UPDATE documents SET status = ?") && values[0] === "uploaded") {
              throw new Error("Injected private document finalization failure");
            }
            statements.push({ query, values });
            const result = statement.run(...values);
            return { meta: { changes: result.changes } };
          }
        };
      } };
    }
  };
  const kv = new Map();
  const DOCUMENTS_KV = {
    async put(key, value) { kv.set(key, value); },
    async get(key) { return kv.get(key) ?? null; },
    async delete(key) {
      if (failDocumentObjectDelete) { throw new Error("Injected private document object cleanup failure"); }
      kv.delete(key);
    }
  };
  return {
    DB, DOCUMENTS_KV, kv, sqlite, statements,
    setDocumentInsertFailure(value) { failDocumentInsert = value; },
    setDocumentFinalizationFailure(value) { failDocumentFinalization = value; },
    setDocumentObjectDeleteFailure(value) { failDocumentObjectDelete = value; }
  };
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

test("private document routes fail closed when durable storage is unavailable", async t => {
  const directory = mkdtempSync(join(tmpdir(), "private-document-unavailable-"));
  const server = createServer({
    env: {
      NODE_ENV: "production", APP_ORIGIN: publicOrigin,
      AUTH_SETUP_TOKEN: "private-document-unavailable-setup-token-123"
    },
    dataDir: directory,
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "private-document-unavailable" }),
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
  const nodeOrigin = `http://127.0.0.1:${port}`;
  server.setAllowedHosts([new URL(nodeOrigin).host, new URL(publicOrigin).host]);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const setupOrigin = nodeOrigin;
  const setup = await fetch(setupOrigin + "/auth/register/options", {
    method: "POST",
    headers: { origin: publicOrigin, "content-type": "application/json" },
    body: JSON.stringify({ setupToken: "private-document-unavailable-setup-token-123" })
  }).then(response => response.json());
  const registration = await fetch(setupOrigin + "/auth/register/verify", {
    method: "POST",
    headers: { origin: publicOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: setup.attemptId, response: { id: "private-unavailable-key" } })
  });
  assert.equal(registration.status, 200);
  const nodeCookie = registration.headers.get("set-cookie").split(";")[0];

  const workerFixture = createWorkerEnvironment(t);
  delete workerFixture.DOCUMENTS_KV;
  const [nodeUnavailable, workerUnavailable] = await Promise.all([
    fetch(setupOrigin + "/api/v1/private/documents", {
      method: "POST",
      headers: { origin: publicOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: JSON.stringify(upload)
    }).then(responseResult),
    worker.fetch(new Request(publicOrigin + "/api/v1/private/documents", {
      method: "POST",
      headers: {
        origin: publicOrigin,
        cookie: "__Host-admin_session=private-session-a",
        "content-type": "application/json"
      },
      body: JSON.stringify(upload)
    }), workerFixture).then(responseResult)
  ]);
  assert.deepEqual(nodeUnavailable, {
    status: 503, body: { error: "Private document storage is unavailable on this Node deployment." }
  });
  assert.deepEqual(workerUnavailable, {
    status: 503, body: { error: "Durable private document storage is not configured." }
  });
  const [nodeMalformed, workerMalformed] = await Promise.all([
    fetch(setupOrigin + "/api/v1/private/documents", {
      method: "POST",
      headers: { origin: publicOrigin, cookie: nodeCookie, "content-type": "application/json" },
      body: "{"
    }).then(responseResult),
    worker.fetch(new Request(publicOrigin + "/api/v1/private/documents", {
      method: "POST",
      headers: {
        origin: publicOrigin,
        cookie: "__Host-admin_session=private-session-a",
        "content-type": "application/json"
      },
      body: "{"
    }), workerFixture).then(responseResult)
  ]);
  assert.deepEqual(nodeMalformed, nodeUnavailable, "Node storage gate runs before JSON parsing");
  assert.deepEqual(workerMalformed, workerUnavailable, "Worker storage gate runs before JSON parsing");
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM documents").get().total, 0);
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM private_document_facts").get().total, 0);
  assert.equal(workerFixture.kv.size, 0);
});

test("paired Node and Worker private-document deletion preserves tenant ownership", async t => {
  const directory = mkdtempSync(join(tmpdir(), "private-document-parity-"));
  const sentEmails = [];
  let credentialSequence = 0;
  const server = createServer({
    env: { AUTH_SETUP_TOKEN: "private-document-parity-setup-token-123456" },
    dataDir: directory,
    emailSender: async message => { sentEmails.push(message); },
    webauthn: {
      generateRegistrationOptions: async () => ({ challenge: "private-document-parity-" + (++credentialSequence) }),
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
  const nodeOrigin = `http://127.0.0.1:${port}`;
  const nodeFetch = (path, method, body, cookie, requestOrigin = nodeOrigin) => fetch(nodeOrigin + path, {
      method,
      headers: {
        origin: requestOrigin,
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
  const nodeCall = async (path, method, body, cookie, requestOrigin = nodeOrigin) => {
    const response = await nodeFetch(path, method, body, cookie, requestOrigin);
    return responseResult(response);
  };

  const setupOptionsResponse = await nodeFetch("/auth/register/options", "POST", {
    setupToken: "private-document-parity-setup-token-123456"
  });
  assert.equal(setupOptionsResponse.status, 200);
  const setupOptions = await setupOptionsResponse.json();
  const nodeOwnerRegistration = await nodeFetch("/auth/register/verify", "POST", {
    attemptId: setupOptions.attemptId, response: { id: "private-key-a" }
  });
  assert.equal(nodeOwnerRegistration.status, 200);
  const ownerCookie = nodeOwnerRegistration.headers.get("set-cookie").split(";")[0];

  const signupResponse = await fetch(nodeOrigin + "/auth/signup", {
    method: "POST",
    headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ email: "private-user-b@example.test", displayName: "Private User B" })
  });
  assert.equal(signupResponse.status, 200);
  const verificationToken = decodeURIComponent(sentEmails.at(-1).text.match(/#verify=([^\s]+)/)[1]);
  const verified = await fetch(nodeOrigin + "/auth/signup/verify", {
    method: "POST", headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ token: verificationToken })
  }).then(response => response.json());
  const enrollment = await fetch(nodeOrigin + "/auth/register/options", {
    method: "POST", headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ enrollmentToken: verified.enrollmentToken })
  }).then(response => response.json());
  const nodeUserBResponse = await fetch(nodeOrigin + "/auth/register/verify", {
    method: "POST", headers: { origin: nodeOrigin, "content-type": "application/json" },
    body: JSON.stringify({ attemptId: enrollment.attemptId, response: { id: "private-key-b" } })
  });
  assert.equal(nodeUserBResponse.status, 200);
  const nodeUserBCookie = nodeUserBResponse.headers.get("set-cookie").split(";")[0];

  const nodeOwnerUploadResponse = await nodeCall("/api/v1/private/documents", "POST", upload, ownerCookie);
  const workerFixture = createWorkerEnvironment(t);
  const nodeConcurrentId = "private-document-node-concurrent-reservation";
  const nodeConcurrentA = { ...upload, documentId: nodeConcurrentId,
    encryptedBytes: Buffer.from("first concurrent Node ciphertext").toString("base64") };
  const nodeConcurrentB = { ...upload, documentId: nodeConcurrentId,
    encryptedBytes: Buffer.from("second concurrent Node ciphertext").toString("base64") };
  const [nodeConcurrentResultA, nodeConcurrentResultB] = await Promise.all([
    nodeCall("/api/v1/private/documents", "POST", nodeConcurrentA, ownerCookie),
    nodeCall("/api/v1/private/documents", "POST", nodeConcurrentB, ownerCookie)
  ]);
  const nodeConcurrentWinner = nodeConcurrentResultA.status === 201 ? nodeConcurrentA : nodeConcurrentB;
  const nodeConcurrentLoser = nodeConcurrentResultA.status === 201 ? nodeConcurrentResultB : nodeConcurrentResultA;
  assert.equal([nodeConcurrentResultA, nodeConcurrentResultB].filter(result => result.status === 201).length, 1);
  assert.deepEqual(nodeConcurrentLoser, {
    status: 409, body: { error: "A private document with this identifier already exists." }
  });
  const nodeConcurrentStored = await nodeCall("/api/v1/private/documents/" + nodeConcurrentId, "GET", undefined, ownerCookie);
  assert.equal(nodeConcurrentStored.body.encryptedBytes, nodeConcurrentWinner.encryptedBytes,
    "a concurrent Node loser must not overwrite the winning encrypted object");
  const env = workerFixture;
  const workerCall = async (path, method, body, token, requestOrigin = publicOrigin) => {
    const response = await worker.fetch(new Request(publicOrigin + path, {
      method,
      headers: {
        ...(token ? { cookie: "__Host-admin_session=" + token } : {}),
        ...(method === "POST" || method === "DELETE" ? { origin: requestOrigin } : {}),
        ...(method === "POST" ? { "content-type": "application/json" } : {})
      },
      ...(method === "POST" ? { body: JSON.stringify(body) } : {})
    }), env);
    return responseResult(response);
  };
  const workerOwnerUpload = await workerCall("/api/v1/private/documents", "POST", upload, "private-session-a");
  assert.equal(nodeOwnerUploadResponse.status, 201);
  assert.deepEqual(workerOwnerUpload, nodeOwnerUploadResponse);
  const nodeDocumentsBeforeOriginRejects = (await nodeCall("/api/v1/private/documents", "GET", undefined, ownerCookie)).body.documents;
  const workerDocumentsBeforeOriginRejects = (await workerCall("/api/v1/private/documents", "GET", undefined, "private-session-a")).body.documents;
  const statementsBeforeOriginRejects = workerFixture.statements.length;
  const objectsBeforeOriginRejects = new Map(workerFixture.kv);
  const nodeCrossOriginPost = await fetch(nodeOrigin + "/api/v1/private/documents", {
    method: "POST",
    headers: { origin: "https://attacker.example", cookie: ownerCookie, "content-type": "application/json" },
    body: "{ malformed JSON"
  }).then(responseResult);
  const workerCrossOriginPost = await worker.fetch(new Request(publicOrigin + "/api/v1/private/documents", {
    method: "POST",
    headers: {
      origin: "https://attacker.example", cookie: "__Host-admin_session=private-session-a", "content-type": "application/json"
    },
    body: "{ malformed JSON"
  }), workerFixture).then(responseResult);
  const nodeCrossOriginDelete = await nodeCall("/api/v1/private/documents/" + documentId, "DELETE", undefined, ownerCookie, "https://attacker.example");
  const workerCrossOriginDelete = await workerCall("/api/v1/private/documents/" + documentId, "DELETE", undefined, "private-session-a", "https://attacker.example");
  for (const result of [nodeCrossOriginPost, workerCrossOriginPost, nodeCrossOriginDelete, workerCrossOriginDelete]) {
    assert.deepEqual(result, { status: 403, body: { error: "Request origin not allowed." } });
  }
  assert.equal(workerFixture.statements.length, statementsBeforeOriginRejects, "cross-origin writes do not insert or remove D1 metadata");
  assert.deepEqual([...workerFixture.kv], [...objectsBeforeOriginRejects], "cross-origin writes do not alter encrypted object storage");
  assert.deepEqual((await nodeCall("/api/v1/private/documents", "GET", undefined, ownerCookie)).body.documents, nodeDocumentsBeforeOriginRejects,
    "cross-origin POST and DELETE leave Node document metadata unchanged");
  assert.equal((await nodeCall("/api/v1/private/documents/" + documentId, "GET", undefined, ownerCookie)).body.encryptedBytes, encryptedBytes,
    "cross-origin DELETE leaves the Node encrypted object retrievable");
  assert.deepEqual((await workerCall("/api/v1/private/documents", "GET", undefined, "private-session-a")).body.documents, workerDocumentsBeforeOriginRejects,
    "cross-origin POST and DELETE leave Worker document metadata unchanged");
  assert.deepEqual(await nodeCall("/api/v1/private/documents", "POST", {
    ...upload, encryptedBytes: Buffer.from("different Node retry ciphertext").toString("base64")
  }, ownerCookie), {
    status: 409, body: { error: "A private document with this identifier already exists." }
  });
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM documents").get().total, 1,
    JSON.stringify({ upload: workerOwnerUpload, kvSize: workerFixture.kv.size, rows: workerFixture.sqlite.prepare("SELECT * FROM documents").all(), statements: workerFixture.statements }));
  const storedObjectKey = "ziidi:documents:legacy-owner/" + documentId;
  const originalStoredObject = workerFixture.kv.get(storedObjectKey);
  const concurrentId = "private-document-concurrent-reservation";
  const concurrentA = { ...upload, documentId: concurrentId,
    encryptedBytes: Buffer.from("first concurrent ciphertext").toString("base64") };
  const concurrentB = { ...upload, documentId: concurrentId,
    encryptedBytes: Buffer.from("second concurrent ciphertext").toString("base64") };
  const [concurrentResultA, concurrentResultB] = await Promise.all([
    workerCall("/api/v1/private/documents", "POST", concurrentA, "private-session-a"),
    workerCall("/api/v1/private/documents", "POST", concurrentB, "private-session-a")
  ]);
  const concurrentWinner = concurrentResultA.status === 201 ? concurrentA : concurrentB;
  const concurrentLoser = concurrentResultA.status === 201 ? concurrentResultB : concurrentResultA;
  assert.equal([concurrentResultA, concurrentResultB].filter(result => result.status === 201).length, 1);
  assert.deepEqual(concurrentLoser, {
    status: 409, body: { error: "A private document with this identifier already exists." }
  });
  assert.equal(JSON.parse(workerFixture.kv.get("ziidi:documents:legacy-owner/" + concurrentId)).encryptedBytes,
    concurrentWinner === concurrentA ? concurrentA.encryptedBytes : concurrentB.encryptedBytes,
    "a concurrent loser must not overwrite the winning encrypted object");
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM documents").get().total, 2);
  const duplicateUpload = await workerCall("/api/v1/private/documents", "POST", {
    ...upload, encryptedBytes: Buffer.from("different encrypted bytes").toString("base64")
  }, "private-session-a");
  assert.deepEqual(duplicateUpload, {
    status: 409, body: { error: "A private document with this identifier already exists." }
  });
  assert.equal(workerFixture.kv.get(storedObjectKey), originalStoredObject,
    "duplicate ID rejection must not overwrite the existing encrypted object");

  const insertFailureId = "private-document-insert-failure";
  workerFixture.setDocumentInsertFailure(true);
  let insertFailure;
  try {
    insertFailure = await workerCall("/api/v1/private/documents", "POST", {
      ...upload, documentId: insertFailureId
    }, "private-session-a");
  } finally {
    workerFixture.setDocumentInsertFailure(false);
  }
  assert.deepEqual(insertFailure, { status: 500, body: { error: "The request could not be completed." } });
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + insertFailureId), false,
    "metadata reservation failure must happen before any encrypted object write");
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM documents").get().total, 2);

  const finalizationFailureId = "private-document-finalization-failure";
  workerFixture.setDocumentFinalizationFailure(true);
  let finalizationFailure;
  try {
    finalizationFailure = await workerCall("/api/v1/private/documents", "POST", {
      ...upload, documentId: finalizationFailureId
    }, "private-session-a");
  } finally {
    workerFixture.setDocumentFinalizationFailure(false);
  }
  assert.deepEqual(finalizationFailure, { status: 500, body: { error: "The request could not be completed." } });
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + finalizationFailureId), false,
    "failed upload finalization must remove the reserved encrypted object");
  assert.equal(workerFixture.sqlite.prepare("SELECT COUNT(*) AS total FROM documents").get().total, 2,
    "failed upload finalization must remove its uncompleted metadata reservation");
  const cleanupRequiredId = "private-document-cleanup-required";
  workerFixture.setDocumentFinalizationFailure(true);
  workerFixture.setDocumentObjectDeleteFailure(true);
  let cleanupRequired;
  try {
    cleanupRequired = await workerCall("/api/v1/private/documents", "POST", {
      ...upload, documentId: cleanupRequiredId
    }, "private-session-a");
  } finally {
    workerFixture.setDocumentFinalizationFailure(false);
    workerFixture.setDocumentObjectDeleteFailure(false);
  }
  assert.deepEqual(cleanupRequired, { status: 500, body: { error: "The request could not be completed." } });
  assert.equal(workerFixture.sqlite.prepare("SELECT status FROM documents WHERE id = ?").get(cleanupRequiredId).status,
    "cleanup_required");
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + cleanupRequiredId), true,
    "failed compensation retains a tracked cleanup reservation");
  const workerList = await workerCall("/api/v1/private/documents", "GET", undefined, "private-session-a");
  assert.equal(workerList.status, 200);
  assert.equal(workerList.body.count, 2, JSON.stringify(workerList));
  assert.equal((await workerCall("/api/v1/private/documents/" + cleanupRequiredId, "GET", undefined,
    "private-session-a")).status, 404, "cleanup-required encrypted objects remain hidden from user retrieval");

  const detailPath = "/api/v1/private/documents/" + documentId;
  const nodeDenied = await nodeCall(detailPath, "DELETE", undefined, nodeUserBCookie);
  const workerDenied = await workerCall(detailPath, "DELETE", undefined, "private-session-b");
  assert.equal(nodeDenied.status, 404);
  assert.deepEqual(workerDenied, nodeDenied);

  const [nodeStillOwned, workerStillOwned] = await Promise.all([
    nodeCall(detailPath, "GET", undefined, ownerCookie),
    workerCall(detailPath, "GET", undefined, "private-session-a")
  ]);
  assert.equal(nodeStillOwned.status, 200);
  assert.equal(workerStillOwned.status, 200, JSON.stringify(workerStillOwned));
  assert.equal(workerStillOwned.body.document.documentId, documentId);
  assert.equal(workerStillOwned.body.document.sourceType, nodeStillOwned.body.document.sourceType);
  assert.equal(workerStillOwned.body.document.status, nodeStillOwned.body.document.status);
  assert.equal(nodeStillOwned.body.encryptedBytes, encryptedBytes);
  assert.equal(workerStillOwned.body.encryptedBytes, encryptedBytes);
  assert.equal(workerFixture.kv.has(storedObjectKey), true, "a foreign delete must preserve the owner's encrypted KV object");
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + concurrentId), true,
    "deleting another document must preserve the concurrently reserved object");
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + cleanupRequiredId), true,
    "failed compensation remains separately tracked and does not affect the owner's document");

  const [nodeDeleted, workerDeleted] = await Promise.all([
    nodeCall(detailPath, "DELETE", undefined, ownerCookie),
    workerCall(detailPath, "DELETE", undefined, "private-session-a")
  ]);
  assert.deepEqual(nodeDeleted, { status: 200, body: { ok: true } });
  assert.deepEqual(workerDeleted, nodeDeleted);
  assert.deepEqual(await nodeCall(detailPath, "GET", undefined, ownerCookie), { status: 404, body: { error: "The private document was not found." } });
  assert.deepEqual(await workerCall(detailPath, "GET", undefined, "private-session-a"), { status: 404, body: { error: "The private document was not found." } });
  assert.equal(workerFixture.kv.has(storedObjectKey), false, "owner deletion removes the encrypted KV object");
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + concurrentId), true,
    "deleting one owned document must preserve the other owned document");
  assert.equal(workerFixture.kv.has("ziidi:documents:legacy-owner/" + cleanupRequiredId), true,
    "the cleanup-required object remains available for operational recovery");

  const [nodeAnonymous, workerAnonymous] = await Promise.all([
    nodeCall(detailPath, "DELETE", undefined, null),
    workerCall(detailPath, "DELETE", undefined, null)
  ]);
  assert.equal(nodeAnonymous.status, 401);
  assert.deepEqual(workerAnonymous, nodeAnonymous);
});
