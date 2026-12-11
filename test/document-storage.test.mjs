/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/document-storage.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import encryption from "../scripts/document-encryption.js";
import documentStorage from "../scripts/document-storage.js";

const KEY_BYTES = 32;

function createFakeDb() {
  const documents = new Map();
  let failDocumentInsert = false;
  function statement(sql, values) {
    const normalized = String(sql || "").replace(/\s+/g, " ").trim();
    const compute = async () => {
      if (normalized.startsWith("INSERT INTO documents")) {
        if (failDocumentInsert) { throw new Error("Injected private document metadata insert failure"); }
        const row = { id: String(values[0] || ""), user_id: String(values[1] || ""), source_type: String(values[2] || ""),
          title: String(values[3] || ""), status: String(values[4] || "uploaded"), encryption_key_id: String(values[5] || ""),
          uploaded_at: String(values[6] || ""), source_url: String(values[7] || ""), size_bytes: Number(values[8] || 0) };
        if ([...documents.values()].some(existing => existing.id === row.id)) {
          throw Object.assign(new Error("UNIQUE constraint failed: documents.id"), { status: 409 });
        }
        documents.set(row.user_id + "\u0000" + row.id, row);
        return { results: [], meta: { changes: 1 } };
      }
      if (normalized.startsWith("UPDATE documents SET status = ?")) {
        const [status, userId, documentId, expectedStatus] = values;
        const row = documents.get(String(userId || "") + "\u0000" + String(documentId || ""));
        if (row && row.status === expectedStatus) { row.status = String(status); return { results: [], meta: { changes: 1 } }; }
        return { results: [], meta: { changes: 0 } };
      }
      if (normalized.startsWith("DELETE FROM documents")) {
        const [userId, documentId, expectedStatus] = values;
        const key = String(userId || "") + "\u0000" + String(documentId || "");
        const row = documents.get(key);
        const removed = row && (!expectedStatus || row.status !== expectedStatus) ? documents.delete(key) : false;
        return { results: [], meta: { changes: removed ? 1 : 0 } };
      }
      if (normalized.startsWith("DELETE FROM private_document_facts")) { return { results: [] }; }
      if (normalized.startsWith("SELECT") && normalized.includes("FROM documents")) {
        if (normalized.includes("ORDER BY")) {
          const userId = String(values[0] || "");
          const rows = [];
          documents.forEach((row, key) => {
            const separator = key.indexOf("\u0000");
            const rowUserId = separator >= 0 ? String(row.user_id || "") : "";
            const rowId = separator >= 0 ? String(row.id || "") : key;
            if (rowUserId === userId && (!normalized.includes("status = 'uploaded'") || row.status === "uploaded")) {
              rows.push(Object.assign({}, row, { id: rowId }));
            }
          });
          rows.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
          return { results: rows };
        }
        if (normalized.includes("WHERE id = ?")) {
          const row = [...documents.values()].find(item => item.id === String(values[0] || "")) || null;
          return { results: row ? [row] : [] };
        }
        const row = documents.get(String(values[0] || "") + "\u0000" + String(values[1] || "")) || null;
        if (row && normalized.includes("status = 'uploaded'") && row.status !== "uploaded") { return { results: [] }; }
        return { results: row ? [row] : [] };
      }
      return { results: [] };
    };
    const result = compute();
    const all = async () => result;
    const first = async () => (await result).results[0] || null;
    const run = async () => (await result).meta || { ok: true, meta: { changes: 1 } };
    return { all, first, run };
  }
  const db = (sql, ...values) => statement(sql, values);
  return { db, documents, setDocumentInsertFailure(value) { failDocumentInsert = value; } };
}

function fakeS3Fetch() {
  const calls = [];
  const objects = new Map();
  const fetchImpl = async (url, init) => {
    const requestUrl = new URL(String(url));
    const method = String(init?.method || "GET");
    const body = init?.body ? Buffer.from(await new Response(init.body).arrayBuffer()) : null;
    calls.push({ method, url: requestUrl.toString(), body });
    const key = requestUrl.pathname.replace(/^\//, "").split("/").slice(1).join("/");
    if (method === "PUT") { objects.set(key, body); return { ok: true, status: 200 }; }
    if (method === "GET") {
      const value = objects.get(key);
      if (!value) { return { ok: false, status: 404 }; }
      return { ok: true, status: 200, arrayBuffer: async () => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) };
    }
    if (method === "DELETE") { objects.delete(key); return { ok: true, status: 204 }; }
    return { ok: false, status: 405 };
  };
  return { fetchImpl, calls, objects };
}

test("private document encryption seals bytes with AES-256-GCM and round trips", async () => {
  const plaintext = Buffer.from("broker-statement-ciphertext-payload", "utf8");
  const sealed = await encryption.encrypt(plaintext, Buffer.alloc(KEY_BYTES, 3));
  assert.ok(sealed.startsWith(encryption.SEALED_PREFIX));
  const decrypted = await encryption.decrypt(sealed, Buffer.alloc(KEY_BYTES, 3));
  assert.equal(Buffer.from(decrypted).toString("utf8"), plaintext.toString("utf8"));
  const tampered = Buffer.from(sealed, "base64");
  tampered[tampered.length - 1] ^= 0x01;
  await assert.rejects(() => encryption.decrypt(tampered.toString("base64"), Buffer.alloc(KEY_BYTES, 3)), /decrypt|seal|AES/i);
});

test("private document storage round trips encrypted bytes per user", async () => {
  const storage = await documentStorage.createDocumentStorage({ backend: "memory" });
  const encryptedBytes = Buffer.from([9, 8, 7, 6, 5]);
  await storage.store("user-a", "doc-1", encryptedBytes, { documentId: "doc-1", userId: "user-a", sourceType: "broker_statement", status: "uploaded" });
  const record = await storage.retrieve("user-a", "doc-1");
  assert.equal(record.encryptedBytes.toString("base64"), encryptedBytes.toString("base64"));
  const other = await storage.retrieve("user-b", "doc-1");
  assert.equal(other, null);
});

test("configured storage backends reject missing persistence configuration", async () => {
  assert.throws(
    () => documentStorage.createKVDocumentStorage({ namespace: "ziidi:documents", KV: null }),
    { status: 503 }
  );
  await assert.rejects(() => documentStorage.createS3DocumentStorage({
    namespace: "ziidi:documents", bucket: "", accessKeyId: "", secretAccessKey: "", region: ""
  }), { status: 503 });
});

test("private document provider swap changes backend without changing handlers", async () => {
  const memory = await documentStorage.createDocumentStorage({ backend: "memory" });
  await memory.store("user-a", "doc-1", Buffer.from("sealed-bytes"), { documentId: "doc-1", userId: "user-a" });
  assert.equal((await memory.retrieve("user-a", "doc-1")).encryptedBytes.toString(), "sealed-bytes");

  const s3 = await documentStorage.createDocumentStorage({
    backend: "s3",
    namespace: "ziidi:documents",
    bucket: "ziidi-documents",
    accessKeyId: "test-key",
    secretAccessKey: "test-secret",
    region: "us-east-1",
    fetchImpl: fakeS3Fetch().fetchImpl
  });
  assert.equal(s3.backend, "s3");
  await s3.store("user-a", "doc-1", Buffer.from("sealed-bytes"));
  const retrieved = await s3.retrieve("user-a", "doc-1");
  assert.equal(retrieved.encryptedBytes.toString("utf8"), "sealed-bytes");

  const swapped = await memory.retrieve("user-a", "doc-1");
  assert.equal(swapped.encryptedBytes.toString(), "sealed-bytes");
});

test("private document handlers enforce consent, scoping and lifecycle", async () => {
  const storage = await documentStorage.createDocumentStorage({ backend: "memory" });
  const { db } = createFakeDb();
  const handle = (method, url, body, session) => documentStorage.handlePrivateDocuments({ method, url, body, session, db, storage });

  await assert.rejects(() => handle("POST", new URL("http://localhost/api/v1/private/documents"), { sourceType: "broker_statement", encryptedBytes: Buffer.from("c").toString("base64") }, { userId: "user-a" }), { status: 400 });

  const created = await handle("POST", new URL("http://localhost/api/v1/private/documents"),
    { sourceType: "broker_statement", encryptedBytes: Buffer.from("sealed-payload").toString("base64"), consent: true }, { userId: "user-a" });
  assert.equal(created.status, 201);
  assert.ok(created.body.documentId);

  const listed = await handle("GET", new URL("http://localhost/api/v1/private/documents"), null, { userId: "user-a" });
  assert.equal(listed.status, 200);
  assert.equal(listed.body.count, 1);
  assert.equal(listed.body.documents[0].sourceType, "broker_statement");

  const retrieved = await handle("GET", new URL("http://localhost/api/v1/private/documents/" + created.body.documentId), null, { userId: "user-a" });
  assert.equal(retrieved.status, 200);
  assert.equal(retrieved.body.encryptedBytes, Buffer.from("sealed-payload").toString("base64"));

  const denied = await handle("GET", new URL("http://localhost/api/v1/private/documents/" + created.body.documentId), null, { userId: "user-b" }).catch((error) => error);
  assert.equal(denied.status, 404);

  const removed = await handle("DELETE", new URL("http://localhost/api/v1/private/documents/" + created.body.documentId), { confirm: true }, { userId: "user-a" });
  assert.equal(removed.status, 200);
  const gone = await handle("GET", new URL("http://localhost/api/v1/private/documents/" + created.body.documentId), null, { userId: "user-a" }).catch((error) => error);
  assert.equal(gone.status, 404);
});

test("private document handlers reject anonymous sessions", async () => {
  const storage = await documentStorage.createDocumentStorage({ backend: "memory" });
  const { db } = createFakeDb();
  await assert.rejects(() => documentStorage.handlePrivateDocuments({
    method: "GET", url: new URL("http://localhost/api/v1/private/documents"), body: null, session: null, db, storage
  }), { status: 401 });
});

test("metadata reservation failure does not write or remove an object", async () => {
  const { db, documents, setDocumentInsertFailure } = createFakeDb();
  let objectWrites = 0;
  let objectDeletes = 0;
  const storage = {
    async store() { objectWrites += 1; },
    async remove() { objectDeletes += 1; }
  };
  setDocumentInsertFailure(true);
  await assert.rejects(() => documentStorage.handlePrivateDocuments({
    method: "POST",
    url: new URL("http://localhost/api/v1/private/documents"),
    body: {
      documentId: "reservation-failure", sourceType: "broker_statement",
      encryptedBytes: Buffer.from("sealed bytes").toString("base64"), consent: true
    },
    session: { userId: "user-a" }, db, storage
  }), /Injected private document metadata insert failure/);
  assert.equal(objectWrites, 0);
  assert.equal(objectDeletes, 0, "a failed reservation must not clean up an object owned by another request");
  assert.equal(documents.size, 0);
});

test("an old interrupted uploading reservation stays hidden and blocks document ID retry", async () => {
  const { db, documents } = createFakeDb();
  const documentId = "interrupted-upload-reservation";
  const oldTimestamp = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  documents.set("user-a\u0000" + documentId, {
    id: documentId,
    user_id: "user-a",
    source_type: "broker_statement",
    title: "Interrupted synthetic upload",
    status: "uploading",
    encryption_key_id: "local-key",
    uploaded_at: oldTimestamp,
    source_url: "",
    size_bytes: 12
  });
  let objectWrites = 0;
  const storage = {
    async store() { objectWrites++; },
    async retrieve() { return null; },
    async remove() { return false; }
  };
  const handle = (method, body = null) => documentStorage.handlePrivateDocuments({
    method,
    url: new URL("http://localhost/api/v1/private/documents" + (method === "GET" ? "/" + documentId : "")),
    body,
    session: { userId: "user-a" },
    db,
    storage
  });

  await assert.rejects(() => handle("POST", {
    documentId,
    sourceType: "broker_statement",
    encryptedBytes: Buffer.from("new encrypted bytes").toString("base64"),
    consent: true
  }), { status: 409 });
  const listed = await documentStorage.handlePrivateDocuments({
    method: "GET", url: new URL("http://localhost/api/v1/private/documents"), body: null,
    session: { userId: "user-a" }, db, storage
  });
  assert.deepEqual(listed.body.documents, []);
  await assert.rejects(() => handle("GET"), { status: 404 });
  assert.equal(objectWrites, 0, "the colliding retry does not overwrite or replace the prior object");
  assert.equal(documents.get("user-a\u0000" + documentId).status, "uploading");
});
