/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mocks/mock-vector.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
/**
 * Agent 5 shared TEST scaffolding — NOT a production vector search
 * implementation and NOT a published `VectorAdapter` protocol. The repo does
 * not ship vector search; see docs/INTERFACES.md (Agent 5 verification) and
 * the "Vector adapter" section there for what is published vs. not present.
 *
 * This mock provides a free, local, deterministic stand-in so agents can test
 * isolation without any provider, API key, embedding vendor, paid infrastructure
 * (no Cloudflare R2/Vectorize/paid Workers AI), or network access.
 *
 * Semantics mirror the documented account-scoping rules:
 *   - public results have userId === null
 *   - private results require an authenticated caller userId match
 *   - cross-account results, snippets, metadata, content hashes and vectors
 *     are never returned; embeddings are never returned to callers
 *   - private content is never sent to any external provider (there is none)
 */

function fail(message) {
  throw new Error("mock-vector: " + message);
}

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1);
}

/** Deterministic local bag-of-words embedding. TEST-ONLY; not semantic; never returned. */
function localEmbedding(text, dims) {
  const size = dims || 16;
  const vector = new Array(size).fill(0);
  for (const token of tokenize(text)) {
    let hash = 0;
    for (let i = 0; i < token.length; i++) hash = (hash * 31 + token.charCodeAt(i)) >>> 0;
    vector[hash % size] += 1;
  }
  return vector;
}

function score(queryTokens, docTokens) {
  if (!queryTokens.length || !docTokens.length) return 0;
  const docSet = new Set(docTokens);
  let overlap = 0;
  for (const token of queryTokens) if (docSet.has(token)) overlap += 1;
  return overlap / queryTokens.length;
}

function createMockVector() {
  const records = new Map(); // id -> record; private records never leave scope checks

  function publicView(rec) {
    // embedding and full private content intentionally omitted
    return {
      documentId: rec.documentId,
      score: rec._score || 0,
      snippet: rec.snippet || "",
      metadata: rec.metadata || {},
      provenance: rec.provenance || {}
    };
  }

  return {
    /** indexDocument(documentId, text, metadata). Local embedding; no provider call. */
    async indexDocument(documentId, text, metadata) {
      if (!documentId || typeof documentId !== "string") fail("documentId is required");
      const meta = metadata || {};
      const userId = meta.userId === undefined ? null : meta.userId;
      if (userId !== null && typeof userId !== "string") fail("userId must be a string or null");
      // private content is never embedded by any external provider; there is no provider here
      if (meta.clientSideEncrypted === true && meta.privateEmbeddingConsent !== true && userId !== null) {
        // encrypted private snippets may still be stored locally; never forwarded
        meta = { ...meta };
      }
      const record = {
        documentId,
        userId,
        snippet: typeof meta.snippet === "string" ? meta.snippet : "",
        metadata: { ...meta, userId, embedding: undefined },
        provenance: {
          sourceUrl: meta.sourceUrl || null,
          publishedAt: meta.publishedAt || null,
          periodFrom: meta.periodFrom || null,
          periodTo: meta.periodTo || null,
          authority: meta.authority || null,
          licenseStatus: meta.licenseStatus || "verify-before-production",
          sourceType: meta.sourceType || "unknown",
          status: meta.status || "unavailable",
          currency: meta.currency || null,
          unit: meta.unit || null,
          denominator: meta.denominator || null,
          chunkId: meta.chunkId || documentId + "#0",
          page: meta.page === undefined ? null : meta.page,
          sectionTitle: meta.sectionTitle || null,
          ingestedAt: meta.ingestedAt || null,
          contentHash: meta.contentHash || null
        },
        _embedding: localEmbedding((meta.snippet || "") + " " + String(text || "")),
        _docTokens: tokenize((meta.snippet || "") + " " + String(text || ""))
      };
      records.set(documentId, record);
    },

    /** searchDocuments(query, userId, limit). Caller userId is server-derived, never caller-selected. */
    async searchDocuments(query, userId, limit) {
      const caller = userId === undefined ? null : userId;
      if (caller !== null && typeof caller !== "string") fail("userId must be a string or null");
      const max = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 10;
      const queryTokens = tokenize(query);
      const out = [];
      for (const rec of records.values()) {
        const isPublic = rec.userId === null;
        const isOwnPrivate = rec.userId !== null && caller !== null && rec.userId === caller;
        if (!isPublic && !isOwnPrivate) continue; // no cross-account leakage
        const view = publicView(rec);
        view._score = score(queryTokens, rec._docTokens);
        out.push(view);
      }
      out.sort((a, b) => (b._score || 0) - (a._score || 0));
      return out.slice(0, max).map((view) => {
        const { _score, ...rest } = view;
        rest.score = _score;
        return rest;
      });
    },

    /** deleteDocument removes a public document's vectors. */
    async deleteDocument(documentId) {
      const rec = records.get(documentId);
      if (rec && rec.userId === null) records.delete(documentId);
    },

    /** deletePrivateDocument removes private vectors only for exact account match. */
    async deletePrivateDocument(documentId, userId) {
      const rec = records.get(documentId);
      if (rec && rec.userId !== null && rec.userId === userId) records.delete(documentId);
    },

    size() {
      return records.size;
    }
  };
}

module.exports = { createMockVector, localEmbedding };
