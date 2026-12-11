/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/document-storage.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// Private document storage layer: backend storage abstraction, free-provider swap
// and authenticated document handlers for the Ziidi Assist /api/v1 documents family.
// Zero-billing constraint: backends are memory (local dev), KV (free Cloudflare tier)
// and S3-compatible (Backblaze B2, Supabase Storage, self-hosted MinIO). No paid provider.
"use strict";

const DEFAULT_NAMESPACE = "ziidi:documents";
const PRIVATE_BASE = "/api/v1/private/documents";

function memoryKey(userId, documentId) { return userId + "/" + documentId; }

function createMemoryDocumentStorage() {
  const records = new Map();
  return {
    backend: "memory",
    async store(userId, documentId, encryptedBytes, metadata) {
      records.set(memoryKey(userId, documentId), { encryptedBytes, metadata: metadata || null });
      return true;
    },
    async retrieve(userId, documentId) {
      const record = records.get(memoryKey(userId, documentId));
      return record || null;
    },
    async remove(userId, documentId) {
      return records.delete(memoryKey(userId, documentId));
    }
  };
}

function createKVDocumentStorage({ namespace, KV }) {
  if (!KV || typeof KV.put !== "function" || typeof KV.get !== "function" || typeof KV.delete !== "function") {
    const error = new Error("A configured key-value namespace is required for private document storage.");
    error.status = 503;
    throw error;
  }
  return {
    backend: "kv",
    async store(userId, documentId, encryptedBytes, metadata) {
      const key = namespace + ":" + userId + "/" + documentId;
      await KV.put(key, JSON.stringify({ encryptedBytes: encryptedBytes.toString("base64"), metadata }));
      return true;
    },
    async retrieve(userId, documentId) {
      const key = namespace + ":" + userId + "/" + documentId;
      const raw = await KV.get(key);
      if (!raw) { return null; }
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      return { encryptedBytes: Buffer.from(String(parsed.encryptedBytes || ""), "base64"), metadata: parsed.metadata || null };
    },
    async remove(userId, documentId) {
      await KV.delete(namespace + ":" + userId + "/" + documentId);
      return true;
    }
  };
}

async function sha256Hex(message) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) { throw new Error("WebCrypto SHA-256 is required for S3 signing."); }
  const digest = await subtle.digest("SHA-256", message);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function dateStampNow() {
  const now = new Date();
  const pad = (n, width = 2) => String(n).padStart(width, "0");
  return now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + "T"
    + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + "Z";
}

async function signS3Request({ method, bucket, key, accessKeyId, secretAccessKey, region, headers, bodyBytes }) {
  const subtle = globalThis.crypto?.subtle;
  const enc = new TextEncoder();
  const stamp = dateStampNow();
  const payloadHash = await sha256Hex(bodyBytes || new Uint8Array(0));
  const canonicalHeaders = [
    "host:" + (headers.host || "s3.local"),
    "x-amz-content-sha256:" + payloadHash,
    "x-amz-date:" + stamp,
  ].sort().join("\n") + "\n";
  const signedHeaders = ["host", "x-amz-content-sha256", "x-amz-date"].sort().join(";");
  const canonicalRequest = [method, "/" + bucket + "/" + key, "", canonicalHeaders, signedHeaders, payloadHash].join("\n") + "\n";
  const hashHex = await sha256Hex(enc.encode(canonicalRequest));
  const stringToSign = ["AWS4-HMAC-SHA256", stamp, stamp.slice(0, 8) + "/" + region + "/s3/aws4_request", hashHex].join("\n");
  async function hmac(keyBytes, message) {
    const key = await subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await subtle.sign("HMAC", key, message);
    return new Uint8Array(signature);
  }
  const kDate = await hmac(enc.encode("AWS4" + secretAccessKey), enc.encode(stamp));
  const kRegion = await hmac(kDate, enc.encode(region));
  const kService = await hmac(kRegion, enc.encode("s3"));
  const kSigning = await hmac(kService, enc.encode("aws4_request"));
  const signature = await hmac(kSigning, enc.encode(stringToSign));
  const signatureHex = Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
  const host = headers.host || "s3.local";
  const nextHeaders = Object.assign({}, headers, {
    host: host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": stamp,
    authorization: "AWS4-HMAC-SHA256 Credential=" + accessKeyId + "/" + stamp.slice(0, 8) + "/" + region + "/s3/aws4_request, SignedHeaders=" + signedHeaders + ", Signature=" + signatureHex
  });
  const url = "https://" + host + "/" + bucket + "/" + key;
  return { url, headers: nextHeaders };
}

async function createS3DocumentStorage({ namespace, bucket, accessKeyId, secretAccessKey, region, fetchImpl }) {
  if (![bucket, accessKeyId, secretAccessKey, region].every(value => typeof value === "string" && value.trim())) {
    const error = new Error("Complete S3-compatible storage configuration is required for private documents.");
    error.status = 503;
    throw error;
  }
  const doFetch = fetchImpl || (async (input, init) => fetch(input, init));
  async function signedFetch(method, userId, documentId, bodyBytes) {
    const key = namespace + "/" + userId + "/" + documentId;
    const signed = await signS3Request({
      method: method,
      bucket: bucket,
      key: key,
      accessKeyId: accessKeyId,
      secretAccessKey: secretAccessKey,
      region: region,
      headers: { "content-type": "application/octet-stream" },
      bodyBytes: bodyBytes || new Uint8Array(0)
    });
    const response = await doFetch(signed.url, { method: method, headers: signed.headers, body: bodyBytes || undefined });
    return response;
  }
  return {
    backend: "s3",
    async store(userId, documentId, encryptedBytes) {
      const response = await signedFetch("PUT", userId, documentId, encryptedBytes);
      if (!response.ok) { throw new Error("The encrypted document could not be stored. Status " + response.status + "."); }
      return true;
    },
    async retrieve(userId, documentId) {
      const response = await signedFetch("GET", userId, documentId, null);
      if (response.status === 404) { return null; }
      if (!response.ok) { throw new Error("The encrypted document could not be read. Status " + response.status + "."); }
      const decrypted = Buffer.from(new Uint8Array(await response.arrayBuffer()));
      return { encryptedBytes: decrypted, metadata: null };
    },
    async remove(userId, documentId) {
      const response = await signedFetch("DELETE", userId, documentId, null);
      if (response.status === 404) { return false; }
      if (!response.ok) { throw new Error("The encrypted document could not be deleted. Status " + response.status + "."); }
      return true;
    }
  };
}

async function createDocumentStorage(options) {
  const backend = options.backend || "memory";
  const namespace = options.namespace || DEFAULT_NAMESPACE;
  if (backend === "memory") { return createMemoryDocumentStorage(); }
  if (backend === "kv") { return createKVDocumentStorage({ namespace: namespace, KV: options.KV }); }
  if (backend === "s3") { return createS3DocumentStorage({ namespace: namespace, bucket: options.bucket, accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey, region: options.region, fetchImpl: options.fetchImpl }); }
  throw new Error("Unknown document storage backend: " + backend);
}

function notFound(message) { const error = new Error(message || "The private document was not found."); error.status = 404; return error; }

function documentFromRow(row) {
  if (!row) { return null; }
  return {
    documentId: String(row.id || ""),
    userId: String(row.user_id || ""),
    sourceType: String(row.source_type || ""),
    title: String(row.title || ""),
    status: String(row.status || "uploaded"),
    encryptionKeyId: String(row.encryption_key_id || ""),
    uploadedAt: String(row.uploaded_at || ""),
    sourceUrl: String(row.source_url || ""),
    sizeBytes: Number(row.size_bytes || 0)
  };
}

const DOCUMENT_COLUMNS = "id, user_id, source_type, title, status, encryption_key_id, uploaded_at, source_url, size_bytes";

function createPrivateDocumentHandlers({ db, storage }) {
  async function allRows(sql, ...values) {
    const result = await db(sql, ...values).all();
    return result?.results || [];
  }
  async function oneRow(sql, ...values) {
    const result = await db(sql, ...values).first();
    return result || null;
  }
  async function runWrite(sql, ...values) {
    const statement = db(sql, ...values);
    if (typeof statement?.run !== "function") { throw new Error("Private document database adapter does not support writes."); }
    return statement.run();
  }
  function conflict() {
    const error = new Error("A private document with this identifier already exists.");
    error.status = 409;
    return error;
  }
  return {
    async store({ userId, body }) {
      const consent = body?.consent;
      if (consent !== true) { const error = new Error("Confirm that you chose this document and want to store it in your private account."); error.status = 400; throw error; }
      const sourceType = String(body?.sourceType || "");
      if (!sourceType) { const error = new Error("A sourceType is required for private documents."); error.status = 400; throw error; }
      const encryptedBytes = Buffer.from(String(body?.encryptedBytes || ""), "base64");
      if (!encryptedBytes.length) { const error = new Error("Send encrypted document bytes."); error.status = 400; throw error; }
      const documentId = String(body?.documentId || "");
      const storageId = documentId || ("doc-" + userId + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10));
      const encryptionKeyId = String(body?.encryptionKeyId || "local-key");
      const uploadedAt = new Date().toISOString();
      const existing = await oneRow("SELECT id, user_id, status FROM documents WHERE id = ?", storageId);
      if (existing) { throw conflict(); }
      try {
        await runWrite("INSERT INTO documents (id, user_id, source_type, title, status, encryption_key_id, uploaded_at, source_url, size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          storageId, userId, sourceType, String(body?.title || ""), "uploading", encryptionKeyId, uploadedAt, String(body?.sourceUrl || ""), encryptedBytes.length);
      } catch (error) {
        let reserved = null;
        try { reserved = await oneRow("SELECT id, user_id, status FROM documents WHERE id = ?", storageId); }
        catch (_) { /* Preserve the original storage error when the reservation state is unavailable. */ }
        if (reserved) { throw conflict(); }
        throw error;
      }

      const metadata = { documentId: storageId, userId, sourceType, uploadedAt, status: "uploading", encryptionKeyId };
      try {
        await storage.store(userId, storageId, encryptedBytes, metadata);
        const updated = await runWrite("UPDATE documents SET status = ? WHERE user_id = ? AND id = ? AND status = ?",
          "uploaded", userId, storageId, "uploading");
        if (updated?.meta && updated.meta.changes !== 1) {
          throw new Error("Private document metadata could not be finalized.");
        }
      } catch (error) {
        let state;
        try { state = await oneRow("SELECT id, user_id, status FROM documents WHERE id = ?", storageId); }
        catch (stateError) {
          console.error("Private document upload state could not be checked:", stateError.message);
          throw error;
        }
        if (state?.status === "uploaded") {
          return { status: 201, body: { documentId: storageId, encryptionKeyId, status: "uploaded" } };
        }
        try {
          await storage.remove(userId, storageId);
          await runWrite("DELETE FROM documents WHERE user_id = ? AND id = ? AND status <> ?", userId, storageId, "uploaded");
        } catch (cleanupError) {
          try {
            await runWrite("UPDATE documents SET status = ? WHERE user_id = ? AND id = ? AND status <> ?",
              "cleanup_required", userId, storageId, "uploaded");
          } catch (statusError) {
            console.error("Private document cleanup state could not be recorded:", statusError.message);
          }
          console.error("Private document upload cleanup failed:", cleanupError.message);
        }
        throw error;
      }
      return { status: 201, body: { documentId: storageId, encryptionKeyId, status: "uploaded" } };
    },
    async list({ userId }) {
      const rows = await allRows("SELECT " + DOCUMENT_COLUMNS + " FROM documents WHERE user_id = ? AND status = 'uploaded' ORDER BY uploaded_at DESC", userId);
      const documents = rows.map(documentFromRow);
      return { status: 200, body: { version: 1, status: "uploaded", documents, count: documents.length } };
    },
    async retrieve({ userId, documentId }) {
      const result = await db("SELECT " + DOCUMENT_COLUMNS + " FROM documents WHERE user_id = ? AND id = ? AND status = 'uploaded'", userId, documentId).all();
      const document = documentFromRow((result?.results || [])[0]);
      if (!document) { throw notFound(); }
      const record = await storage.retrieve(userId, documentId);
      if (!record) { throw notFound(); }
      return { status: 200, body: { document, encryptedBytes: record.encryptedBytes.toString("base64") } };
    },
    async remove({ userId, documentId }) {
      const row = await oneRow("SELECT id FROM documents WHERE user_id = ? AND id = ? AND status = 'uploaded'", userId, documentId);
      if (!row) { throw notFound(); }
      await storage.remove(userId, documentId);
      await runWrite("DELETE FROM documents WHERE user_id = ? AND id = ?", userId, documentId);
      await runWrite("DELETE FROM private_document_facts WHERE user_id = ? AND document_id = ?", userId, documentId);
      return { status: 200, body: { ok: true } };
    }
  };
}

async function handlePrivateDocuments({ method, url, body, session, db, storage }) {
  const userId = session?.userId;
  if (!userId) { const error = new Error("Sign in with a passkey to continue."); error.status = 401; throw error; }
  const requestUrl = url || new URL("http://localhost" + PRIVATE_BASE);
  const path = String(requestUrl.pathname || PRIVATE_BASE);
  const handler = createPrivateDocumentHandlers({ db, storage });
  if (path === PRIVATE_BASE) {
    if (method === "POST") { return handler.store({ userId, body }); }
    if (method === "GET") { return handler.list({ userId }); }
    const error = new Error("Method not allowed."); error.status = 405; throw error;
  }
  const detailMatch = path.match(/^\/api\/v1\/private\/documents\/([^/]+)$/);
  if (detailMatch) {
    const documentId = decodeURIComponent(detailMatch[1]);
    if (method === "GET") { return handler.retrieve({ userId, documentId }); }
    if (method === "DELETE") { return handler.remove({ userId, documentId }); }
    const error = new Error("Method not allowed."); error.status = 405; throw error;
  }
  const error = new Error("Unknown private document endpoint."); error.status = 404; throw error;
}

module.exports = {
  DEFAULT_NAMESPACE, PRIVATE_BASE, privateBasePath: () => PRIVATE_BASE,
  createMemoryDocumentStorage, createKVDocumentStorage, createS3DocumentStorage, createDocumentStorage,
  handlePrivateDocuments, documentFromRow, createPrivateDocumentHandlers, notFound
};
