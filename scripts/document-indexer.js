/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/document-indexer.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

/**
 * Additive public-document indexing pipeline:
 * fetch -> extract -> chunk -> embed -> index -> metadata link.
 *
 * Only public NSE announcements, NSE financial results, CBK bulletins and macro
 * context are accepted. Private uploads are rejected. No scan is silently
 * parsed: scanned/image-only PDFs are marked needs_ocr_unavailable / missing.
 * Conditional GET, SHA-256 content deduplication and ingestion-run records are
 * provided. No Cloudflare billing, R2, Vectorize, paid Workers AI or paid NSE
 * licensing is used. Inject any free VectorAdapter implementation.
 */

const { LocalHashingEmbeddingAdapter, PUBLIC_SOURCE_TYPES, sha256, normalizedSourceType, normalizeStatus, boundedSnippet } = require("./vector-adapter.js");

const DEFAULT_CHUNK_CHARS = 1800;
const DEFAULT_CHUNK_OVERLAP = 200;
const DEFAULT_USER_AGENT = "ZiidiAssistResearchIndexer/1.0 (+public-document-index; no account data)";

function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function asText(value) { return typeof value === "string" ? value : value == null ? "" : String(value); }
function rawToText(value) { if (typeof value === "string") return value; if (value instanceof Uint8Array) return new TextDecoder().decode(value); if (value instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(value)); return asText(value); }
function nullableText(value) { const text = asText(value).trim(); return text || null; }
function safeHttpUrl(value, base = null) { const text = nullableText(value); if (!text) return null; try { const url = new URL(text, base || undefined); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; } }
function normalizeSourceType(value) { const type = normalizedSourceType(value); if (!PUBLIC_SOURCE_TYPES.includes(type)) fail("Public indexing is limited to NSE announcements, NSE financial results, CBK bulletins and macro context."); return type; }
function decodeEntities(value) { return asText(value).replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16) || 32)); }
function stripTags(html) { return decodeEntities(asText(html).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(); }
function htmlToText(html) {
  let text = asText(html).replace(/<!--[\s\S]*?-->/g, " ").replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ");
  text = text.replace(/<(br|hr)\b[^>]*>/gi, "\n").replace(/<\/(p|div|section|article|header|footer|h[1-6]|li|tr|table|blockquote|pre)>/gi, "\n").replace(/<(p|div|section|article|header|footer|h[1-6]|li|tr|table|blockquote|pre)\b[^>]*>/gi, "\n").replace(/<\/(td|th)>/gi, " ");
  return decodeEntities(text.replace(/<[^>]+>/g, " ")).replace(/[ \t\f\v]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function extractTables(html, sourceUrl = null) {
  const tables = []; const tableRegex = /<table\b[^>]*>([\s\S]*?)<\/table>/gi; let match;
  while ((match = tableRegex.exec(asText(html)))) {
    const body = match[1]; const rows = []; const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi; let rowMatch;
    while ((rowMatch = rowRegex.exec(body))) { const cells = []; const cellRegex = /<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi; let cellMatch; while ((cellMatch = cellRegex.exec(rowMatch[1]))) cells.push({ type: cellMatch[1].toLowerCase() === "th" ? "header" : "cell", text: stripTags(cellMatch[2]) }); if (cells.length) rows.push(cells); }
    const captionMatch = body.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i); tables.push({ caption: captionMatch ? stripTags(captionMatch[1]) : null, rows, text: stripTags(body), sourceUrl, structurallyAvailable: rows.length > 0 });
  }
  return tables;
}
function extractLinks(html, sourceUrl = null) { const links = []; const regex = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi; let match; while ((match = regex.exec(asText(html)))) { const url = safeHttpUrl(match[1] || match[2] || match[3], sourceUrl); if (url) links.push({ url, text: stripTags(match[4]), sourceUrl }); } return links; }
function extractMeta(html, names) { const source = asText(html); for (const name of names) { const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); const patterns = [new RegExp(`<meta\\b[^>]*(?:name|property)\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i"), new RegExp(`<meta\\b[^>]*content\\s*=\\s*["']([^"']*)["'][^>]*(?:name|property)\\s*=\\s*["']${escaped}["']`, "i")]; for (const pattern of patterns) { const match = source.match(pattern); if (match) return decodeEntities(match[1]).trim(); } } return null; }
function extractHtmlPages(html) { const source = asText(html); const pages = []; const pageRegex = /<(?:div|section|article)\b[^>]*(?:class|id)\s*=\s*["'][^"']*page[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section|article)>/gi; let match; let page = 1; while ((match = pageRegex.exec(source))) { const text = htmlToText(match[1]); if (text) pages.push({ page, text, sectionTitle: extractSectionTitle(match[1]), anchor: "page-" + page }); page++; } if (pages.length) return pages; const formFeedPages = source.split(/\f|<!--\s*page(?:-break)?\s*(?:\d+)?\s*-->/i); if (formFeedPages.length > 1) return formFeedPages.map((part, index) => ({ page: index + 1, text: htmlToText(part), sectionTitle: extractSectionTitle(part), anchor: "page-" + (index + 1) })).filter((item) => item.text); return []; }
function extractSectionTitle(html) { const match = asText(html).match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i); return match ? stripTags(match[1]) : null; }

async function extractDocument(input = {}, options = {}) {
  const raw = input.raw ?? input.text ?? input.body ?? ""; const contentType = (nullableText(input.contentType) || "text/plain").toLowerCase(); const sourceUrl = safeHttpUrl(input.sourceUrl || input.url); const providedTitle = nullableText(input.title); const documentId = nullableText(input.documentId);
  const baseMetadata = { documentId, sourceType: input.sourceType || "nse_announcement", title: providedTitle, publishedAt: nullableText(input.publishedAt), periodFrom: nullableText(input.periodFrom), periodTo: nullableText(input.periodTo), currency: nullableText(input.currency), unit: nullableText(input.unit), denominator: nullableText(input.denominator), status: normalizeStatus(input.status || "curated"), sourceUrl, authority: nullableText(input.authority), licenseStatus: nullableText(input.licenseStatus) || "unknown", sourceKey: nullableText(input.sourceKey), metadata: input.metadata || {} };
  const looksPdf = contentType.includes("pdf") || (raw instanceof Uint8Array && raw.length >= 4 && raw[0] === 0x25 && raw[1] === 0x50 && raw[2] === 0x44 && raw[3] === 0x46) || (raw instanceof ArrayBuffer && new Uint8Array(raw).length >= 4 && new Uint8Array(raw)[0] === 0x25 && new Uint8Array(raw)[1] === 0x50 && new Uint8Array(raw)[2] === 0x44 && new Uint8Array(raw)[3] === 0x46) || (typeof raw === "string" && raw.startsWith("%PDF"));
  if (looksPdf) {
    const extractPdf = options.extractPdf || options.extract; let extracted = null;
    if (typeof extractPdf === "function") { try { extracted = await extractPdf(raw, { ...input, contentType }); } catch { extracted = null; } }
    if (!extracted || (!nullableText(extracted.text) && !(Array.isArray(extracted.pages) && extracted.pages.length))) return { ...baseMetadata, text: "", pages: [], tables: [], links: [], title: providedTitle || "Untitled PDF", status: "missing", extractionStatus: "needs_ocr_unavailable", needsOcr: true, scanned: true, note: "needs OCR / unavailable; scanned or image-only PDF was not silently parsed", contentType };
    const pages = Array.isArray(extracted.pages) ? extracted.pages.map((page, index) => ({ page: Number.isSafeInteger(page.page) ? page.page : index + 1, text: asText(page.text), sectionTitle: nullableText(page.sectionTitle), anchor: nullableText(page.anchor) || "page-" + (page.page ?? index + 1), tables: Array.isArray(page.tables) ? page.tables : [], links: Array.isArray(page.links) ? page.links : [] })) : [];
    return { ...baseMetadata, ...extracted, sourceUrl, title: nullableText(extracted.title) || providedTitle || "Untitled PDF", text: nullableText(extracted.text) || pages.map((page) => page.text).join("\n\n"), pages, tables: Array.isArray(extracted.tables) ? extracted.tables : pages.flatMap((page) => page.tables || []), links: Array.isArray(extracted.links) ? extracted.links : [], needsOcr: extracted.needsOcr === true, extractionStatus: extracted.needsOcr === true ? "needs_ocr_unavailable" : "extracted", contentType };
  }
  const isHtml = contentType.includes("html") || contentType.includes("xhtml") || /<\/?[a-z][\s\S]*>/i.test(rawToText(raw)); const textSource = rawToText(raw);
  if (isHtml) {
    const titleMatch = textSource.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i); const publishedAt = nullableText(input.publishedAt) || extractMeta(textSource, ["article:published_time", "date", "dc.date", "citation_publication_date", "published_time"]); const pages = extractHtmlPages(textSource); const text = htmlToText(textSource); const tables = extractTables(textSource, sourceUrl); const links = extractLinks(textSource, sourceUrl);
    return { ...baseMetadata, publishedAt, title: providedTitle || (titleMatch ? stripTags(titleMatch[1]) : extractSectionTitle(textSource)) || "Untitled document", text, pages: pages.length ? pages : (text ? [{ page: null, text, sectionTitle: extractSectionTitle(textSource), anchor: "document", tables, links }] : []), tables, links, extractionStatus: text ? "extracted" : "missing", needsOcr: false, contentType };
  }
  const text = textSource.trim(); return { ...baseMetadata, title: providedTitle || "Untitled document", text, pages: text ? [{ page: null, text, sectionTitle: null, anchor: "document", tables: [], links: [] }] : [], tables: [], links: [], extractionStatus: text ? "extracted" : "missing", needsOcr: false, contentType };
}

function splitText(text, maxChars, overlap) { const paragraphs = asText(text).split(/\n{2,}|\n(?=\S)/).map((part) => part.trim()).filter(Boolean); const chunks = []; let current = "";
  function push() { if (current.trim()) chunks.push(current.trim()); current = ""; }
  for (const paragraph of paragraphs) { if (paragraph.length > maxChars) { push(); let start = 0; while (start < paragraph.length) { chunks.push(paragraph.slice(start, start + maxChars)); start += Math.max(1, maxChars - overlap); } continue; } if (current && current.length + paragraph.length + 2 > maxChars) { const tail = current.slice(-overlap); push(); current = tail ? tail + "\n\n" + paragraph : paragraph; } else current = current ? current + "\n\n" + paragraph : paragraph; }
  push(); return chunks;
}

function chunkDocument(extracted, options = {}) {
  if (!extracted || extracted.needsOcr === true || extracted.extractionStatus === "needs_ocr_unavailable") return []; const maxChars = Number.isSafeInteger(options.maxChars) && options.maxChars >= 200 ? options.maxChars : DEFAULT_CHUNK_CHARS; const overlap = Number.isSafeInteger(options.overlap) && options.overlap >= 0 && options.overlap < maxChars ? options.overlap : DEFAULT_CHUNK_OVERLAP; const pages = Array.isArray(extracted.pages) && extracted.pages.length ? extracted.pages : (extracted.text ? [{ page: null, text: extracted.text, sectionTitle: null, anchor: "document", tables: extracted.tables || [], links: extracted.links || [] }] : []); const chunks = []; const metadata = extracted.metadata || {};
  for (const [pageIndex, page] of pages.entries()) { const pageNumber = Number.isSafeInteger(page.page) ? page.page : (page.page == null ? null : pageIndex + 1); const sectionTitle = nullableText(page.sectionTitle) || extracted.sectionTitle || null; const anchor = nullableText(page.anchor) || (pageNumber == null ? "document" : "page-" + pageNumber); const pieces = splitText(page.text, maxChars, overlap); pieces.forEach((text, chunkIndex) => { const chunkId = `p${pageNumber == null ? "x" : pageNumber}-s${pageIndex}-c${chunkIndex}`; chunks.push({ documentId: extracted.documentId, text, chunkId, page: pageNumber, sectionTitle, anchor, pageAnchor: anchor, tables: Array.isArray(page.tables) ? page.tables : [], links: Array.isArray(page.links) ? page.links : [], metadata }); }); }
  return chunks;
}

function metadataForChunk(extracted, chunk, { source = {}, ingestedAt = null, embeddingModel = null } = {}) {
  const documentId = nullableText(extracted.documentId) || nullableText(source.documentId); if (!documentId) fail("documentId is required."); const sourceType = normalizeSourceType(source.sourceType || extracted.sourceType || source.type); const status = normalizeStatus(extracted.status || source.status || "curated");
  return { documentId, userId: null, sourceType, title: nullableText(extracted.title) || nullableText(source.title) || "Untitled document", publishedAt: nullableText(extracted.publishedAt) || nullableText(source.publishedAt), periodFrom: nullableText(extracted.periodFrom) || nullableText(source.periodFrom), periodTo: nullableText(extracted.periodTo) || nullableText(source.periodTo), currency: nullableText(extracted.currency) || nullableText(source.currency), unit: nullableText(extracted.unit) || nullableText(source.unit), denominator: nullableText(extracted.denominator) || nullableText(source.denominator), status, sourceUrl: safeHttpUrl(extracted.sourceUrl) || safeHttpUrl(source.sourceUrl) || safeHttpUrl(source.url), authority: nullableText(extracted.authority) || nullableText(source.authority), licenseStatus: nullableText(extracted.licenseStatus) || nullableText(source.licenseStatus) || "unknown", chunkId: chunk.chunkId, page: chunk.page ?? null, sectionTitle: chunk.sectionTitle ?? null, anchor: chunk.anchor ?? null, citation: nullableText(extracted.citation) || nullableText(source.citation), sourceKey: nullableText(extracted.sourceKey) || nullableText(source.sourceKey), ingestedAt, embeddingModel, extractionStatus: extracted.extractionStatus || "extracted", needsOcr: extracted.needsOcr === true, metadataLink: { documentId, metadataTable: "investor_documents", factsTable: "document_facts" } };
}

function assertPublicSource(source, extracted) {
  const userId = source.userId ?? extracted.userId; if (userId != null && userId !== "") fail("Private user uploads are not accepted by the public document indexer.");
  if (source.private === true || source.authority === "user-upload" || extracted.authority === "user-upload") fail("Private user uploads are not accepted by the public document indexer.");
  normalizeSourceType(source.sourceType || extracted.sourceType || source.type);
}

function newRun(runId, startedAt, source, documentId = null) { return { runId, documentId, sourceUrl: safeHttpUrl(source?.sourceUrl || source?.url), sourceType: source?.sourceType || source?.type || null, status: "failed", chunks: 0, contentHash: null, etag: null, lastModified: null, error: null, startedAt, finishedAt: startedAt }; }
function sanitizeError(error) { return (error instanceof Error ? error.message : String(error || "unknown error")).replace(/(password|token|secret|api[-_ ]?key|authorization)\s*[=:]\s*\S+/gi, "$1=redacted").slice(0, 500); }
async function recordRun(recorder, run) { if (typeof recorder === "function") await recorder(run); return run; }

async function fetchSource(source, { fetchImpl = globalThis.fetch, conditionalGet = null, conditionalStore = null } = {}) {
  if (!fetchImpl) fail("Fetch is unavailable.", 503); const sourceUrl = safeHttpUrl(source.sourceUrl || source.url); if (!sourceUrl) fail("A public http(s) source URL is required."); const conditional = (conditionalGet && conditionalGet[sourceUrl]) || (conditionalStore ? await conditionalStore(sourceUrl) : null) || {};
  const headers = { "user-agent": DEFAULT_USER_AGENT, accept: "text/html,application/xhtml+xml,application/pdf,text/plain,application/json;q=0.8,*/*;q=0.1" }; if (conditional.etag) headers["if-none-match"] = conditional.etag; if (conditional.lastModified) headers["if-modified-since"] = conditional.lastModified;
  const response = await fetchImpl(sourceUrl, { method: "GET", headers, credentials: "omit", redirect: "follow" }); if (response.status === 304) return { notModified: true, sourceUrl, etag: conditional.etag || null, lastModified: conditional.lastModified || null }; if (!response.ok) fail(`Public source returned HTTP ${response.status}.`, 502); const bytes = new Uint8Array(await response.arrayBuffer()); return { notModified: false, sourceUrl, bytes, contentType: response.headers.get("content-type") || "", etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified"), status: response.status };
}

async function indexPublicDocument(input, options = {}) {
  const startedAt = new Date(options.now ? options.now() : Date.now()).toISOString(); const source = { ...input }; const documentId = nullableText(source.documentId) || nullableText(source.id); if (!documentId) fail("documentId is required."); const run = newRun(options.runId || randomId(), startedAt, source, documentId); const recorder = options.recordIngestionRun || options.record; const now = options.now || Date.now;
  try {
    if (source.userId != null && source.userId !== "" || source.private === true || source.authority === "user-upload") fail("Private user uploads are not accepted by the public document indexer.");
    const vectorAdapter = options.vectorAdapter; if (!vectorAdapter || typeof vectorAdapter.indexDocument !== "function") fail("A VectorAdapter is required.", 503);
    const hasInlinePublicText = source.raw != null || source.text != null || source.body != null || !!options.extracted;
    const fetched = options.fetched || (hasInlinePublicText ? { notModified: false, sourceUrl: safeHttpUrl(source.sourceUrl || source.url), contentType: source.contentType || "", etag: null, lastModified: null } : await fetchSource(source, options)); run.etag = fetched.etag || null; run.lastModified = fetched.lastModified || null;
    if (fetched.notModified) { run.status = "not_modified"; run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); return { ...run, chunks: [], metadata: null }; }
    const raw = source.raw ?? source.text ?? source.body ?? fetched.bytes; const extracted = options.extracted || await (options.extract || extractDocument)({ ...source, raw, contentType: source.contentType || fetched.contentType || "", sourceUrl: fetched.sourceUrl || source.sourceUrl || source.url, documentId }, options); assertPublicSource(source, extracted);
    if (extracted.needsOcr === true || extracted.extractionStatus === "needs_ocr_unavailable") { run.status = "needs_ocr_unavailable"; run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); return { ...run, chunks: [], metadata: null, note: "needs OCR / unavailable; scanned or image-only PDF was not silently parsed" }; }
    const canonicalText = extracted.text || (extracted.pages || []).map((page) => page.text || "").join("\n\n"); if (!canonicalText.trim()) { run.status = "missing"; run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); return { ...run, chunks: [], metadata: null }; }
    const hash = await sha256(canonicalText.trim()); run.contentHash = hash; const existingHash = options.existingContentHash ?? (options.knownContentHashes ? options.knownContentHashes[documentId] : null);
    if (existingHash === hash) { run.status = "skipped_duplicate"; run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); return { ...run, chunks: [], metadata: null, contentHash: hash, skippedDuplicate: true }; }
    const chunks = chunkDocument(extracted, options.chunking || {}); const ingestedAt = new Date(now()).toISOString(); const embeddingAdapter = options.embeddingAdapter || vectorAdapter.embeddingAdapter || new LocalHashingEmbeddingAdapter(); const embeddingModel = embeddingAdapter.embeddingModel || null; const indexed = []; let metadata = null;
    // Agent 1 owns investor_documents/document_facts. Link vector chunks to documentId; never create or overwrite private account records.
    if (typeof options.storeDocument === "function") await options.storeDocument({ documentId, extracted, chunks, contentHash: hash, ingestedAt, source, metadataLink: { documentId, metadataTable: "investor_documents", factsTable: "document_facts" } });
    for (const chunk of chunks) {
      const chunkMetadata = metadataForChunk(extracted, chunk, { source, ingestedAt, embeddingModel }); const embedding = typeof embeddingAdapter.embed === "function" ? await embeddingAdapter.embed(chunk.text, { isPrivate: false }) : null; // EMBED stage; public text only
      const vectorMetadata = { ...chunkMetadata, contentHash: hash, snippet: boundedSnippet(chunk.text, 500), embedding, ingestedAt };
      await vectorAdapter.indexDocument(documentId, chunk.text, vectorMetadata); indexed.push({ ...chunk, contentHash: hash, metadata: { ...vectorMetadata, embedding: undefined } }); metadata = metadata || chunkMetadata;
    }
    run.status = "success"; run.chunks = indexed.length; run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); return { ...run, chunks: indexed, metadata, contentHash: hash, metadataLink: { documentId, metadataTable: "investor_documents", factsTable: "document_facts" }, sourceUrl: extracted.sourceUrl || source.sourceUrl || source.url || null };
  } catch (error) { run.status = run.status === "needs_ocr_unavailable" ? run.status : "failed"; run.error = sanitizeError(error); run.finishedAt = new Date(now()).toISOString(); await recordRun(recorder, run); if (options.throwOnError === true) throw error; return { ...run, chunks: [], metadata: null }; }
}

async function runPublicIndexing(sources, options = {}) { const list = Array.isArray(sources) ? sources : []; const knownContentHashes = { ...(options.knownContentHashes || {}) }; const results = []; for (const source of list) { const result = await indexPublicDocument(source, { ...options, knownContentHashes, runId: options.runIdForSource ? options.runIdForSource(source) : randomId() }); if (result.contentHash && result.status === "success") knownContentHashes[result.documentId] = result.contentHash; results.push(result); } return results; }

/** Re-index schedule. A deployment may instead invoke runPublicIndexing from cron. */
function schedulePublicIndexing(sources, options = {}) { const intervalMs = Number.isSafeInteger(options.intervalMs) && options.intervalMs > 0 ? options.intervalMs : 3600000; let timer = null; const runOnce = async () => runPublicIndexing(typeof sources === "function" ? await sources() : sources, options); const start = () => { if (timer) return; if (options.runImmediately !== false) void runOnce(); timer = setInterval(() => void runOnce(), intervalMs); return timer; }; const stop = () => { if (timer) clearInterval(timer); timer = null; }; return { start, stop, runOnce }; }

function randomId() { const random = globalThis.crypto?.randomUUID?.(); return random || `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }

module.exports = { indexPublicDocument, runPublicIndexing, schedulePublicIndexing, fetchSource, extractDocument, extractHtmlPages, extractTables, extractLinks, chunkDocument, splitText, metadataForChunk, assertPublicDocument: assertPublicSource, assertPublicSource, DEFAULT_CHUNK_CHARS, DEFAULT_CHUNK_OVERLAP, PUBLIC_SOURCE_TYPES };
