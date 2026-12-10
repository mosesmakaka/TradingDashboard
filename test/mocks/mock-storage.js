/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mocks/mock-storage.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
/**
 * Agent 5 shared TEST scaffolding — NOT a production storage implementation
 * and NOT a published protocol. The repo does not yet publish a `DocumentStorage`
 * protocol (docs/INTERFACES.md, Agent 5 verification). This mock mirrors the
 * observable semantics of the real Document Desk slice:
 *   - document metadata shape of scripts/document-desk.js + migrations/0004_investor_documents.sql
 *   - sample/unavailable statuses, explicit unit/denominator/period/citation
 *   - read-only retrieval; no network; no files written
 *
 * Privacy invariants enforced by this mock (additive guardrails for tests):
 *   - private documents require explicit `consent === true` and a non-null `accountId`
 *   - private documents must arrive already encrypted (`encrypted === true`, `ciphertext`)
 *   - account scoping: private records are only returned to the same `accountId`
 *   - key material is never accepted, stored, returned, or logged
 *
 * The `encryptForTest`/`decryptForTest` helpers are TEST-ONLY reversible
 * scaffolding using node:crypto AES-256-GCM. They are not production crypto,
 * not a reviewed key-management design, and must never protect real data.
 */

const crypto = require("node:crypto");

const SAMPLE_STATUS = "sample";
const UNAVAILABLE_STATUS = "unavailable";
const FORBIDDEN_KEY_FIELDS = ["key", "privateKey", "encryptionKey", "secretKey", "keyMaterial", "masterKey"];

function fail(message) {
  throw new Error("mock-storage: " + message);
}

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** TEST-ONLY. Generates an in-memory key; never persisted or logged. */
function createTestKey() {
  return crypto.randomBytes(32);
}

/** TEST-ONLY. AES-256-GCM encrypt; returns base64 parts; key stays with caller. */
function encryptForTest(plaintext, key) {
  if (typeof plaintext !== "string") fail("plaintext must be a string");
  if (!Buffer.isBuffer(key) || key.length !== 32) fail("key must be a 32-byte Buffer");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    scheme: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}

/** TEST-ONLY. Reverses encryptForTest. */
function decryptForTest(payload, key) {
  if (!isPlainObject(payload)) fail("payload must be an object");
  if (!Buffer.isBuffer(key) || key.length !== 32) fail("key must be a 32-byte Buffer");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(payload.ciphertext, "base64")), decipher.final()]).toString("utf8");
}

function normalizeFact(fact, parent) {
  return {
    metric: String(fact.metric || ""),
    value: typeof fact.value === "number" && Number.isFinite(fact.value) ? fact.value : null,
    unit: String(fact.unit || parent.unit || ""),
    denominator: String(fact.denominator || parent.denominator || ""),
    periodFrom: String(fact.periodFrom || parent.periodFrom || ""),
    periodTo: String(fact.periodTo || parent.periodTo || ""),
    status: String(fact.status || parent.status || UNAVAILABLE_STATUS),
    citation: String(fact.citation || parent.citation || "")
  };
}

function createMockStorage() {
  const documents = new Map(); // key: `${accountScope}::${id}` ; private records stay inside this mock
  const briefings = new Map();

  function scopeKey(accountId, id) {
    return String(accountId || "public") + "::" + String(id);
  }

  function assertNoKeyMaterial(record, path) {
    for (const field of FORBIDDEN_KEY_FIELDS) {
      if (record && Object.prototype.hasOwnProperty.call(record, field)) {
        fail("key material field '" + field + "' must never enter storage (" + path + ")");
      }
    }
  }

  return {
    statusVocabulary: { sample: SAMPLE_STATUS, unavailable: UNAVAILABLE_STATUS },

    /** Store a document. Private documents need consent + accountId + pre-encrypted ciphertext. */
    putDocument(document, options) {
      if (!isPlainObject(document)) fail("document must be an object");
      if (!document.id || typeof document.id !== "string") fail("document.id is required");
      assertNoKeyMaterial(document, "document");
      const opts = options || {};
      const visibility = opts.visibility === "private" ? "private" : "public";
      let record;
      if (visibility === "private") {
        if (opts.consent !== true) fail("explicit user consent is required for private documents");
        if (!opts.accountId || typeof opts.accountId !== "string") fail("accountId is required for private documents");
        if (document.encrypted !== true || typeof document.ciphertext !== "string" || document.ciphertext.length === 0) {
          fail("private documents must be stored as client-side-encrypted ciphertext");
        }
        if (document.plaintext || document.body || document.text) fail("plaintext body must not enter private storage");
        assertNoKeyMaterial(opts, "options");
        record = {
          ...document,
          facts: (document.facts || []).map((fact) => normalizeFact(fact, document)),
          visibility,
          accountId: opts.accountId,
          encrypted: true,
          encryptionScheme: String(document.encryptionScheme || "unspecified-test-scheme"),
          status: String(document.status || UNAVAILABLE_STATUS)
        };
        documents.set(scopeKey(opts.accountId, document.id), record);
      } else {
        // Public sample/issuer evidence: no account scope, read-only.
        record = {
          ...document,
          facts: (document.facts || []).map((fact) => normalizeFact(fact, document)),
          visibility,
          accountId: null,
          encrypted: false,
          status: String(document.status || UNAVAILABLE_STATUS)
        };
        documents.set(scopeKey(null, document.id), record);
      }
      return { id: record.id, visibility: record.visibility, status: record.status };
    },

    /** Retrieve a document; private records only for the same account. */
    getDocument(id, options) {
      const opts = options || {};
      const accountId = typeof opts.accountId === "string" ? opts.accountId : null;
      if (accountId) {
        const own = documents.get(scopeKey(accountId, id));
        if (own && own.visibility === "private") return own;
      }
      const pub = documents.get(scopeKey(null, id));
      if (pub && pub.visibility === "public") return pub;
      return null;
    },

    listDocuments(options) {
      const opts = options || {};
      const accountId = typeof opts.accountId === "string" ? opts.accountId : null;
      const out = [];
      for (const record of documents.values()) {
        if (record.visibility === "public") out.push(record);
        else if (record.visibility === "private" && accountId && record.accountId === accountId) out.push(record);
      }
      return out;
    },

    getFacts(id, options) {
      const doc = this.getDocument(id, options);
      return doc ? doc.facts.slice() : [];
    },

    saveBriefing(briefing) {
      if (!isPlainObject(briefing) || !briefing.id) fail("briefing.id is required");
      assertNoKeyMaterial(briefing, "briefing");
      briefings.set(briefing.id, { ...briefing });
      return { id: briefing.id };
    },

    getBriefing(id) {
      return briefings.get(id) || null;
    },

    /** No cross-account delete; private delete requires matching accountId. */
    deleteDocument(id, options) {
      const opts = options || {};
      const accountId = typeof opts.accountId === "string" ? opts.accountId : null;
      const privateKey = scopeKey(accountId, id);
      const rec = documents.get(privateKey);
      if (rec && rec.visibility === "private" && rec.accountId === accountId) {
        documents.delete(privateKey);
        return true;
      }
      if (documents.delete(scopeKey(null, id))) return true;
      return false;
    },

    size() {
      return documents.size;
    }
  };
}

module.exports = {
  createMockStorage,
  encryptForTest,
  decryptForTest,
  createTestKey,
  SAMPLE_STATUS,
  UNAVAILABLE_STATUS
};
