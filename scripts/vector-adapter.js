/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/vector-adapter.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

/**
 * Vendor-neutral, read-only vector search boundary.
 *
 * Required VectorAdapter protocol (see docs/INTERFACES.md):
 *   async indexDocument(documentId, text, metadata)
 *   async searchDocuments(query, userId, limit) -> SearchResult[]
 *   async deleteDocument(documentId)
 *
 * The public pipeline indexes only public NSE/CBK/macro documents. Public rows
 * have userId=null. Private rows are never produced by document-indexer.js.
 * The optional private path below is deliberately conservative: it requires an
 * explicitly authorized account-scoped adapter, client-side encryption,
 * precomputed local embeddings, and a non-null userId. Private text is not
 * stored, embedded, or returned; snippets must be encrypted by the caller.
 *
 * pgvector swap: construct PgVectorAdapter({query}) with any PostgreSQL client.
 * Qdrant swap: construct QdrantVectorAdapter for self-hosted Qdrant.
 * No Cloudflare R2, Vectorize, paid Workers AI, vendor key, or native change.
 */

const DEFAULT_DIMENSIONS = 1536;
const STATUS_VALUES = Object.freeze(["sample", "missing", "estimated", "stale", "curated"]);
const AUTHORITIES = Object.freeze(["official-primary", "official-context", "user-upload"]);
const PUBLIC_SOURCE_TYPES = Object.freeze([
  "nse_announcement",
  "nse_financial_results",
  "cbk_bulletin",
  "macro_context"
]);

function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function asText(value) { return typeof value === "string" ? value : value == null ? "" : String(value); }
function nullableText(value) { const text = asText(value).trim(); return text || null; }
function safeId(value, name = "id") {
  const text = nullableText(value);
  if (!text || text.length > 240 || /[\u0000-\u001f\u007f]/.test(text)) fail(`Invalid ${name}.`);
  return text;
}
function safeAccountId(value) { return value == null ? null : safeId(value, "userId"); }
function normalizedSourceType(value) {
  const key = asText(value).trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (["nse", "nse_announcements", "nse_announcement", "listed_company_announcement", "issuer_announcement"].includes(key)) return "nse_announcement";
  if (["nse_financial_result", "nse_financial_results", "nse_results", "financial_results", "issuer_result"].includes(key)) return "nse_financial_results";
  if (["cbk", "cbk_bulletin", "cbk_bulletins", "cbk_weekly_bulletin", "cbk_statistical_bulletin"].includes(key)) return "cbk_bulletin";
  if (["macro", "macro_context", "macro_contextual", "macro-context"].includes(key.replace(/_/g, "-")) || key === "macro_context") return "macro_context";
  if (key === "user_upload" || key === "user-upload") return "user-upload";
  return key;
}
function normalizeStatus(value) {
  const status = asText(value).trim().toLowerCase();
  return STATUS_VALUES.includes(status) ? status : "missing";
}
function normalizeAuthority(value) { const authority = nullableText(value); return authority && AUTHORITIES.includes(authority) ? authority : null; }
function safeHttpUrl(value) {
  const text = nullableText(value); if (!text) return null;
  try { const url = new URL(text); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; }
  catch { return null; }
}
function integerOrNull(value) { return Number.isSafeInteger(value) && value >= 0 ? value : null; }
function finiteVector(value, dimensions) {
  if (!Array.isArray(value) || value.length !== dimensions || !value.every(Number.isFinite)) return null;
  return value.map(Number);
}
function sha256(value) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return Promise.reject(new Error("SHA-256 support is unavailable."));
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value instanceof Uint8Array ? value : new Uint8Array(value);
  return subtle.digest("SHA-256", bytes).then((digest) => Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""));
}
function contentHash(text) { return sha256(typeof text === "string" ? text : new TextEncoder().encode(text)); }
function safeTableName(value) { const text = asText(value); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(text)) fail("Invalid vector table name."); return text; }
function safeCollectionName(value) { const text = safeId(value, "collection"); if (!/^[A-Za-z0-9_.-]+$/.test(text)) fail("Invalid Qdrant collection name."); return text; }

function canonicalTokens(text) {
  return (asText(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((token) => token.length > 1);
}
function tokenize(text) {
  const base = canonicalTokens(text);
  const output = [];
  for (const token of base) {
    output.push("t:" + token);
    if (["nairobi", "securities", "exchange"].includes(token)) output.push("t:nse");
    if (["central", "bank"].includes(token)) output.push("t:cbk");
  }
  for (let i = 1; i < base.length; i++) output.push("b:" + base[i - 1] + "_" + base[i]);
  return output;
}
function hashString(value) { // synchronous local FNV-1a; not a cryptographic hash
  let hash = 0x811c9dc5;
  const text = String(value);
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return hash >>> 0;
}
function cosine(a, b) {
  let dot = 0, aa = 0, bb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return aa > 0 && bb > 0 ? dot / Math.sqrt(aa * bb) : 0;
}
function lexicalScore(query, document) {
  const queryTokens = new Set(canonicalTokens(query)); if (!queryTokens.size) return 0;
  const docTokens = new Set(canonicalTokens(document)); let hits = 0;
  for (const token of queryTokens) if (docTokens.has(token)) hits++;
  return hits / queryTokens.size;
}
function boundedSnippet(text, max = 600) {
  const normalized = asText(text).replace(/\s+/g, " ").trim();
  return normalized.length <= max ? normalized : normalized.slice(0, max - 1) + "…";
}

/** Free on-device embedding. Deterministic lexical feature hashing, not a paid service. */
class LocalHashingEmbeddingAdapter {
  constructor({ dimensions = DEFAULT_DIMENSIONS } = {}) {
    if (!Number.isSafeInteger(dimensions) || dimensions < 16 || dimensions > 32768) fail("Invalid embedding dimensions.");
    this.dimensions = dimensions; this.embeddingModel = "local-hashing-v1";
  }
  async embed(text) {
    const vector = new Array(this.dimensions).fill(0); const features = tokenize(text); if (!features.length) return vector;
    const counts = new Map(); for (const feature of features) counts.set(feature, (counts.get(feature) || 0) + 1);
    for (const [feature, count] of counts) {
      const index = hashString(feature) % this.dimensions; const sign = (hashString("sign:" + feature) & 1) ? 1 : -1;
      vector[index] += sign * (1 + Math.log(count));
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    return norm ? vector.map((value) => value / norm) : vector;
  }
  async embedBatch(texts) { return Promise.all(texts.map((text) => this.embed(text))); }
}

/** Optional free/self-hosted semantic embedding endpoint; server-side credentials only. */
class HttpEmbeddingAdapter {
  constructor({ endpoint, model = null, apiKey = null, fetchImpl = globalThis.fetch, dimensions = DEFAULT_DIMENSIONS, headers = {}, publicOnly = true } = {}) {
    if (!endpoint) fail("An embedding endpoint is required."); this.endpoint = String(endpoint); this.model = model; this.apiKey = apiKey;
    this.fetchImpl = fetchImpl; this.dimensions = dimensions; this.headers = headers; this.publicOnly = publicOnly !== false; this.embeddingModel = model || "http-embedding";
  }
  async embed(text, { isPrivate = false } = {}) {
    if (isPrivate) fail("Private content must not be sent to an embedding provider."); if (!this.fetchImpl) fail("Fetch is unavailable.");
    const headers = { "content-type": "application/json", ...this.headers }; if (this.apiKey) headers.Authorization = "Bearer " + this.apiKey;
    const response = await this.fetchImpl(this.endpoint, { method: "POST", headers, body: JSON.stringify({ model: this.model, input: [text], text }) });
    if (!response.ok) fail("Embedding provider is unavailable.", 503); const body = await response.json(); let vector = null;
    if (Array.isArray(body?.data?.[0]?.embedding)) vector = body.data[0].embedding;
    else if (Array.isArray(body?.embeddings?.[0])) vector = body.embeddings[0];
    else if (Array.isArray(body?.embedding)) vector = body.embedding;
    else if (Array.isArray(body?.vectors?.[0])) vector = body.vectors[0];
    const normalized = finiteVector(vector, this.dimensions); if (!normalized) fail("Embedding provider returned an invalid vector.", 503); return normalized;
  }
}

function normalizeMetadata(input, documentId, { isPrivate = false, allowPrivate = false } = {}) {
  const source = input && typeof input === "object" ? input : {}; const id = safeId(documentId || source.documentId, "documentId");
  if (source.documentId != null && safeId(source.documentId, "documentId") !== id) fail("documentId does not match metadata.documentId.");
  const userId = safeAccountId(source.userId); const privateDocument = userId !== null || source.authority === "user-upload" || isPrivate;
  if (privateDocument && !userId) fail("Private documents require a non-null userId.");
  if (privateDocument && !allowPrivate) fail("Private user uploads are not embedded by the public vector pipeline.");
  if (privateDocument && source.authority != null && source.authority !== "user-upload") fail("Private documents require authority=user-upload.");
  const sourceType = privateDocument ? "user-upload" : normalizedSourceType(source.sourceType);
  if (!privateDocument && !PUBLIC_SOURCE_TYPES.includes(sourceType)) fail("Public vector indexing is limited to NSE announcements, NSE financial results, CBK bulletins, and macro context.");
  const status = normalizeStatus(source.status); const title = nullableText(source.title); if (!title) fail("Document title is required.");
  return {
    documentId: id, userId, sourceType, title, publishedAt: nullableText(source.publishedAt), periodFrom: nullableText(source.periodFrom), periodTo: nullableText(source.periodTo),
    currency: nullableText(source.currency), unit: nullableText(source.unit), denominator: nullableText(source.denominator), status,
    sourceUrl: safeHttpUrl(source.sourceUrl), authority: privateDocument ? "user-upload" : normalizeAuthority(source.authority),
    licenseStatus: nullableText(source.licenseStatus) || (privateDocument ? "private" : "unknown"), chunkId: nullableText(source.chunkId) || "",
    page: integerOrNull(source.page), sectionTitle: nullableText(source.sectionTitle), anchor: nullableText(source.anchor), citation: nullableText(source.citation),
    sourceKey: nullableText(source.sourceKey), ingestedAt: nullableText(source.ingestedAt), contentHash: nullableText(source.contentHash),
    snippet: privateDocument ? null : boundedSnippet(source.snippet), embeddingModel: nullableText(source.embeddingModel), extractionStatus: nullableText(source.extractionStatus), needsOcr: source.needsOcr === true,
    metadataLink: source.metadataLink && typeof source.metadataLink === "object" ? { documentId: id, metadataTable: "investor_documents", factsTable: "document_facts" } : { documentId: id, metadataTable: "investor_documents", factsTable: "document_facts" }
  };
}

function publicMetadata(metadata) { // no embeddings, encryption keys, private plaintext, or arbitrary fields
  return {
    documentId: metadata.documentId, userId: metadata.userId, sourceType: metadata.sourceType, title: metadata.title, publishedAt: metadata.publishedAt,
    periodFrom: metadata.periodFrom, periodTo: metadata.periodTo, currency: metadata.currency, unit: metadata.unit, denominator: metadata.denominator,
    status: metadata.status, sourceUrl: metadata.sourceUrl, authority: metadata.authority, licenseStatus: metadata.licenseStatus,
    chunkId: metadata.chunkId, page: metadata.page, sectionTitle: metadata.sectionTitle, anchor: metadata.anchor, citation: metadata.citation, sourceKey: metadata.sourceKey,
    ingestedAt: metadata.ingestedAt, contentHash: metadata.contentHash, snippet: metadata.snippet, embeddingModel: metadata.embeddingModel,
    extractionStatus: metadata.extractionStatus, needsOcr: metadata.needsOcr, metadataLink: metadata.metadataLink
  };
}
function provenance(metadata) {
  return {
    sourceUrl: metadata.sourceUrl, publishedAt: metadata.publishedAt, periodFrom: metadata.periodFrom, periodTo: metadata.periodTo, authority: metadata.authority,
    licenseStatus: metadata.licenseStatus || "unknown", sourceType: metadata.sourceType, status: metadata.status, currency: metadata.currency, unit: metadata.unit,
    denominator: metadata.denominator, chunkId: metadata.chunkId || "", page: metadata.page ?? null, sectionTitle: metadata.sectionTitle ?? null,
    ingestedAt: metadata.ingestedAt ?? null, contentHash: metadata.contentHash ?? null
  };
}
function result(documentId, score, snippet, metadata) { return { documentId, score: Number.isFinite(score) ? Math.max(0, score) : 0, snippet, metadata: publicMetadata(metadata), provenance: provenance(metadata) }; }
function boundedLimit(value, fallback = 10) { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? Math.min(number, 100) : fallback; }
function vectorLiteral(vector) { return "[" + vector.map((value) => Number(value).toString()).join(",") + "]"; }
function qdrantFilter(userId) { const publicOnly = { is_null: { key: "user_id" } }; return userId == null ? { must: [publicOnly] } : { should: [publicOnly, { key: "user_id", match: { value: userId } }] }; }
async function uuidFromString(value) { const hash = await sha256(value); return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`; }

class VectorAdapter {
  async indexDocument(_documentId, _text, _metadata) { throw new Error("VectorAdapter.indexDocument is not implemented."); }
  async searchDocuments(_query, _userId, _limit) { throw new Error("VectorAdapter.searchDocuments is not implemented."); }
  async deleteDocument(_documentId) { throw new Error("VectorAdapter.deleteDocument is not implemented."); }
  async deletePrivateDocument(_documentId, _userId) { throw new Error("VectorAdapter.deletePrivateDocument is not implemented."); }
}

class LocalVectorAdapter extends VectorAdapter {
  constructor({ embeddingAdapter = new LocalHashingEmbeddingAdapter(), allowPrivate = false } = {}) { super(); this.embeddingAdapter = embeddingAdapter; this.allowPrivate = allowPrivate; this.documents = new Map(); }
  async indexDocument(documentId, text, metadata) {
    if (typeof text !== "string" || !text.trim()) fail("Document text is required.");
    const raw = metadata && typeof metadata === "object" ? metadata : {}; const userId = safeAccountId(raw.userId); const isPrivate = userId !== null || raw.authority === "user-upload";
    let embedding; let normalized; let content;
    if (!isPrivate) {
      normalized = normalizeMetadata(raw, documentId, { allowPrivate: false }); content = await contentHash(text); embedding = finiteVector(raw.embedding, this.embeddingAdapter.dimensions) || await this.embeddingAdapter.embed(text, { isPrivate: false });
    } else {
      if (!this.allowPrivate) fail("Private user uploads are not embedded by the public vector pipeline.");
      assertPrivateEmbeddingAuthorization(raw); normalized = normalizeMetadata(raw, documentId, { isPrivate: true, allowPrivate: true }); content = nullableText(raw.contentHash); if (!content) fail("Private documents require a locally computed contentHash.");
      embedding = finiteVector(raw.embedding, this.embeddingAdapter.dimensions); if (!embedding) fail("Private documents require a precomputed local embedding.");
    }
    const key = normalized.documentId + "\u0000" + (normalized.chunkId || ""); const snippet = isPrivate ? "" : boundedSnippet(raw.snippet ?? extractSnippet(text));
    this.documents.set(key, { documentId: normalized.documentId, embedding, snippet, contentHash: content, metadata: { ...normalized, contentHash: content, snippet: isPrivate ? null : snippet } });
  }
  async searchDocuments(query, userId, limit = 10) {
    const q = asText(query).trim(); if (!q) return []; const caller = safeAccountId(userId); const queryVector = await this.embeddingAdapter.embed(q, { isPrivate: false }); const max = boundedLimit(limit);
    const rows = [];
    for (const record of this.documents.values()) {
      const privateDocument = record.metadata.userId !== null; if (privateDocument && record.metadata.userId !== caller) continue; // public + exact own account only
      const score = 0.85 * Math.max(0, cosine(queryVector, record.embedding)) + 0.15 * lexicalScore(q, record.metadata.title + " " + record.snippet);
      rows.push(result(record.documentId, score, record.snippet, record.metadata));
    }
    return rows.sort((a, b) => b.score - a.score || a.documentId.localeCompare(b.documentId) || a.metadata.chunkId.localeCompare(b.metadata.chunkId)).slice(0, max);
  }
  async searchPublicDocuments(query, limit = 10) { return this.searchDocuments(query, null, limit); }
  async deleteDocument(documentId) { const id = safeId(documentId, "documentId"); for (const [key, record] of this.documents) if (record.documentId === id && record.metadata.userId === null) this.documents.delete(key); }
  async deletePrivateDocument(documentId, userId) { const id = safeId(documentId, "documentId"); const account = safeAccountId(userId); if (!account) fail("userId is required."); for (const [key, record] of this.documents) if (record.documentId === id && record.metadata.userId === account) this.documents.delete(key); }
  size() { return this.documents.size; }
}

class PgVectorAdapter extends VectorAdapter {
  constructor({ query, embeddingAdapter = new LocalHashingEmbeddingAdapter(), table = "research_vectors", dimensions = DEFAULT_DIMENSIONS, allowPrivate = false } = {}) {
    super(); if (typeof query !== "function") fail("PgVectorAdapter requires an injected query(sql, params) function."); this.query = query; this.embeddingAdapter = embeddingAdapter; this.table = safeTableName(table); this.dimensions = dimensions; this.allowPrivate = allowPrivate;
  }
  async indexDocument(documentId, text, metadata) {
    if (typeof text !== "string" || !text.trim()) fail("Document text is required."); const raw = metadata && typeof metadata === "object" ? metadata : {}; const userId = safeAccountId(raw.userId); const isPrivate = userId !== null || raw.authority === "user-upload";
    let embedding; let normalized; let content; let snippet;
    if (!isPrivate) { normalized = normalizeMetadata(raw, documentId); content = await contentHash(text); embedding = finiteVector(raw.embedding, this.dimensions) || await this.embeddingAdapter.embed(text, { isPrivate: false }); snippet = boundedSnippet(raw.snippet ?? extractSnippet(text)); }
    else { if (!this.allowPrivate) fail("Private user uploads are not embedded by the public vector pipeline."); assertPrivateEmbeddingAuthorization(raw); normalized = normalizeMetadata(raw, documentId, { isPrivate: true, allowPrivate: true }); content = nullableText(raw.contentHash); embedding = finiteVector(raw.embedding, this.dimensions); if (!content || !embedding) fail("Private documents require contentHash and a precomputed local embedding."); snippet = ""; }
    if (!embedding || embedding.length !== this.dimensions) fail(`Embedding dimension mismatch; expected ${this.dimensions}.`); const key = normalized.documentId + ":" + normalized.chunkId; const stored = { ...normalized, contentHash: content, snippet, metadataLink: normalized.metadataLink };
    await this.query(`INSERT INTO ${this.table} (vector_id, document_id, user_id, source_type, title, published_at, period_from, period_to, currency, unit, denominator, status, source_url, authority, license_status, chunk_id, page, section_title, content_hash, snippet, metadata, embedding, ingested_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22::vector,$23,now()) ON CONFLICT (vector_id) DO UPDATE SET user_id=EXCLUDED.user_id, source_type=EXCLUDED.source_type, title=EXCLUDED.title, published_at=EXCLUDED.published_at, period_from=EXCLUDED.period_from, period_to=EXCLUDED.period_to, currency=EXCLUDED.currency, unit=EXCLUDED.unit, denominator=EXCLUDED.denominator, status=EXCLUDED.status, source_url=EXCLUDED.source_url, authority=EXCLUDED.authority, license_status=EXCLUDED.license_status, page=EXCLUDED.page, section_title=EXCLUDED.section_title, content_hash=EXCLUDED.content_hash, snippet=EXCLUDED.snippet, metadata=EXCLUDED.metadata, embedding=EXCLUDED.embedding, ingested_at=EXCLUDED.ingested_at, updated_at=now()`, [key, normalized.documentId, normalized.userId, normalized.sourceType, normalized.title, normalized.publishedAt, normalized.periodFrom, normalized.periodTo, normalized.currency, normalized.unit, normalized.denominator, normalized.status, normalized.sourceUrl, normalized.authority, normalized.licenseStatus, normalized.chunkId, normalized.page, normalized.sectionTitle, content, snippet, JSON.stringify(stored), vectorLiteral(embedding), normalized.ingestedAt]);
  }
  async searchDocuments(query, userId, limit = 10) {
    const q = asText(query).trim(); if (!q) return []; const caller = safeAccountId(userId); const queryVector = await this.embeddingAdapter.embed(q, { isPrivate: false }); const max = boundedLimit(limit);
    const response = await this.query(`SELECT document_id, snippet, metadata, 1 - (embedding <=> $1::vector) AS score FROM ${this.table} WHERE (user_id IS NULL OR user_id = $3::text) ORDER BY embedding <=> $1::vector ASC LIMIT $2`, [vectorLiteral(queryVector), max, caller]);
    const rows = Array.isArray(response) ? response : response?.rows || [];
    return rows.map((row) => { const raw = typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata || {}; const metadata = normalizeStoredMetadata(raw, row.document_id); return result(row.document_id || metadata.documentId, Number(row.score), row.snippet ?? metadata.snippet ?? "", metadata); }).sort((a, b) => b.score - a.score).slice(0, max);
  }
  async deleteDocument(documentId) { await this.query(`DELETE FROM ${this.table} WHERE document_id = $1 AND user_id IS NULL`, [safeId(documentId, "documentId")]); }
  async deletePrivateDocument(documentId, userId) { const account = safeAccountId(userId); if (!account) fail("userId is required."); await this.query(`DELETE FROM ${this.table} WHERE document_id = $1 AND user_id = $2::text`, [safeId(documentId, "documentId"), account]); }
}

class QdrantVectorAdapter extends VectorAdapter {
  constructor({ baseUrl, collection = "research_public", apiKey = null, fetchImpl = globalThis.fetch, embeddingAdapter = new LocalHashingEmbeddingAdapter(), dimensions = DEFAULT_DIMENSIONS, allowPrivate = false } = {}) {
    super(); if (!baseUrl || !fetchImpl) fail("Qdrant baseUrl and fetch are required."); this.baseUrl = String(baseUrl).replace(/\/+$/, ""); this.collection = safeCollectionName(collection); this.apiKey = apiKey; this.fetchImpl = fetchImpl; this.embeddingAdapter = embeddingAdapter; this.dimensions = dimensions; this.allowPrivate = allowPrivate;
  }
  async request(path, { method = "GET", body = null } = {}) { const headers = {}; if (body) headers["content-type"] = "application/json"; if (this.apiKey) headers["api-key"] = this.apiKey; const response = await this.fetchImpl(this.baseUrl + path, { method, headers, body: body ? JSON.stringify(body) : undefined }); if (!response.ok) fail("Qdrant is unavailable.", 503); return response.json().catch(() => ({})); }
  async ensureCollection() { await this.request("/collections/" + encodeURIComponent(this.collection), { method: "PUT", body: { vectors: { size: this.dimensions, distance: "Cosine" } } }); }
  async indexDocument(documentId, text, metadata) {
    if (typeof text !== "string" || !text.trim()) fail("Document text is required."); const raw = metadata && typeof metadata === "object" ? metadata : {}; const userId = safeAccountId(raw.userId); const isPrivate = userId !== null || raw.authority === "user-upload";
    let embedding; let normalized; let content; let snippet;
    if (!isPrivate) { normalized = normalizeMetadata(raw, documentId); content = await contentHash(text); embedding = finiteVector(raw.embedding, this.dimensions) || await this.embeddingAdapter.embed(text, { isPrivate: false }); snippet = boundedSnippet(raw.snippet ?? extractSnippet(text)); }
    else { if (!this.allowPrivate) fail("Private user uploads are not embedded by the public vector pipeline."); assertPrivateEmbeddingAuthorization(raw); normalized = normalizeMetadata(raw, documentId, { isPrivate: true, allowPrivate: true }); content = nullableText(raw.contentHash); embedding = finiteVector(raw.embedding, this.dimensions); if (!content || !embedding) fail("Private documents require contentHash and a precomputed local embedding."); snippet = ""; }
    if (!embedding || embedding.length !== this.dimensions) fail("Embedding dimension mismatch."); const vectorId = normalized.documentId + ":" + normalized.chunkId; const payload = { ...publicMetadata(normalized), contentHash: content, snippet, user_id: normalized.userId, documentId: normalized.documentId, document_id: normalized.documentId, vectorId, chunkId: normalized.chunkId, page: normalized.page, sectionTitle: normalized.sectionTitle, licenseStatus: normalized.licenseStatus, sourceUrl: normalized.sourceUrl, authority: normalized.authority, sourceType: normalized.sourceType, title: normalized.title, publishedAt: normalized.publishedAt, periodFrom: normalized.periodFrom, periodTo: normalized.periodTo, currency: normalized.currency, unit: normalized.unit, denominator: normalized.denominator, status: normalized.status, ingestedAt: normalized.ingestedAt, metadata: { documentId: normalized.documentId, userId: normalized.userId, sourceType: normalized.sourceType, title: normalized.title, publishedAt: normalized.publishedAt, periodFrom: normalized.periodFrom, periodTo: normalized.periodTo, currency: normalized.currency, unit: normalized.unit, denominator: normalized.denominator, status: normalized.status, sourceUrl: normalized.sourceUrl, authority: normalized.authority, licenseStatus: normalized.licenseStatus, chunkId: normalized.chunkId, page: normalized.page, sectionTitle: normalized.sectionTitle, anchor: normalized.anchor, citation: normalized.citation, sourceKey: normalized.sourceKey, ingestedAt: normalized.ingestedAt, contentHash: content, snippet, embeddingModel: normalized.embeddingModel, extractionStatus: normalized.extractionStatus, needsOcr: normalized.needsOcr, metadataLink: normalized.metadataLink } };
    await this.request("/collections/" + encodeURIComponent(this.collection) + "/points", { method: "PUT", body: { points: [{ id: await uuidFromString(vectorId), vector: embedding, payload }] } });
  }
  async searchDocuments(query, userId, limit = 10) { const q = asText(query).trim(); if (!q) return []; const caller = safeAccountId(userId); const vector = await this.embeddingAdapter.embed(q, { isPrivate: false }); const max = boundedLimit(limit); const response = await this.request("/collections/" + encodeURIComponent(this.collection) + "/points/search", { method: "POST", body: { vector, limit: max, with_payload: true, filter: qdrantFilter(caller) } }); const rows = response?.result || []; return rows.map((row) => { const p = row.payload || {}; const metadata = normalizeStoredMetadata(p.metadata || p, p.document_id || p.documentId); return result(metadata.documentId, Number(row.score), p.snippet ?? metadata.snippet ?? "", metadata); }).sort((a, b) => b.score - a.score).slice(0, max); }
  async deleteDocument(documentId) { await this.request("/collections/" + encodeURIComponent(this.collection) + "/points/delete", { method: "POST", body: { filter: { must: [{ key: "document_id", match: { value: safeId(documentId, "documentId") } }, { is_null: { key: "user_id" } }] } } }); }
  async deletePrivateDocument(documentId, userId) { const account = safeAccountId(userId); if (!account) fail("userId is required."); await this.request("/collections/" + encodeURIComponent(this.collection) + "/points/delete", { method: "POST", body: { filter: { must: [{ key: "document_id", match: { value: safeId(documentId, "documentId") } }, { key: "user_id", match: { value: account } }] } } }); }
}

function assertPrivateEmbeddingAuthorization(metadata) {
  if (metadata.privateEmbeddingConsent !== true) fail("Explicit user consent is required for private embedding.");
  if (metadata.clientSideEncrypted !== true || !nullableText(metadata.encryptionScheme)) fail("Private documents require client-side encryption and encryptionScheme.");
  if (!nullableText(metadata.userId)) fail("Private embedding requires a non-null userId."); if (metadata.authority !== "user-upload") fail("Private documents require authority=user-upload.");
}
function normalizeStoredMetadata(raw, documentId) {
  // Postgres/Qdrant are trusted storage, but output is still allowlisted and scope is rechecked.
  const id = nullableText(raw.documentId || raw.document_id || documentId) || safeId(documentId, "documentId"); const userId = safeAccountId(raw.userId ?? raw.user_id);
  return { documentId: id, userId, sourceType: normalizedSourceType(raw.sourceType || raw.source_type || (userId ? "user-upload" : "nse_announcement")), title: nullableText(raw.title) || "Untitled document", publishedAt: nullableText(raw.publishedAt || raw.published_at), periodFrom: nullableText(raw.periodFrom || raw.period_from), periodTo: nullableText(raw.periodTo || raw.period_to), currency: nullableText(raw.currency), unit: nullableText(raw.unit), denominator: nullableText(raw.denominator), status: normalizeStatus(raw.status), sourceUrl: safeHttpUrl(raw.sourceUrl || raw.source_url), authority: normalizeAuthority(raw.authority) || (userId ? "user-upload" : null), licenseStatus: nullableText(raw.licenseStatus || raw.license_status) || "unknown", chunkId: nullableText(raw.chunkId || raw.chunk_id) || "", page: integerOrNull(raw.page), sectionTitle: nullableText(raw.sectionTitle || raw.section_title), anchor: nullableText(raw.anchor), citation: nullableText(raw.citation), sourceKey: nullableText(raw.sourceKey || raw.source_key), ingestedAt: nullableText(raw.ingestedAt || raw.ingested_at), contentHash: nullableText(raw.contentHash || raw.content_hash), snippet: nullableText(raw.snippet), embeddingModel: nullableText(raw.embeddingModel || raw.embedding_model), extractionStatus: nullableText(raw.extractionStatus || raw.extraction_status), needsOcr: raw.needsOcr === true || raw.needs_ocr === true, metadataLink: { documentId: id, metadataTable: "investor_documents", factsTable: "document_facts" } };
}
function extractSnippet(text) { return boundedSnippet(asText(text).replace(/\s+/g, " ").trim()); }
function assertPublicDocument(metadata) { return normalizeMetadata(metadata, metadata?.documentId); }

module.exports = {
  VectorAdapter, LocalVectorAdapter, InMemoryVectorAdapter: LocalVectorAdapter, PgVectorAdapter, QdrantVectorAdapter, LocalHashingEmbeddingAdapter, HttpEmbeddingAdapter,
  PUBLIC_SOURCE_TYPES, STATUS_VALUES, DEFAULT_DIMENSIONS, normalizeMetadata, assertPublicDocument, publicMetadata, provenance, sha256, contentHash, extractSnippet, boundedSnippet, normalizedSourceType, normalizeStatus
};
