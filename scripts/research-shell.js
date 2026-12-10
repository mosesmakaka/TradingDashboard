/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/research-shell.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

/**
 * Additive Research Lab App Store-style shell.
 * Read-only, evidence-cited, conservative. No trade advice, predictions,
 * urgency cues, celebrations, account reads, or private vector access.
 * Existing Alpha research (/api/v1/research/{tool}) and DocumentDeskStore remain.
 */

const research = require("./research/index.js");
const { LocalVectorAdapter, normalizeStatus } = require("./vector-adapter.js");

const researchPrefix = "/api/v1/research";
const researchEditionPath = "/api/v1/research-edition";
const researchLibraryPath = researchPrefix + "/library";
const documentSearchPath = "/api/v1/search/documents";
const STATUSES = ["sample", "missing", "estimated", "stale", "curated"];
const FEATURED_KINDS = ["issuer_result", "macro_context", "dividend_notice", "research_tool"];
const noStore = { "cache-control": "no-store" };

// GET query parameters are converted only for validation by the existing Alpha
// engine; no values are invented and POST bodies remain unchanged.
function queryInput(searchParams) {
  const numeric = new Set(["periods", "feePct", "returnPct", "shockPct", "targetPct", "entry", "stop", "target", "riskBudget", "price", "quantity"]); const input = {};
  for (const [key, value] of searchParams) { if (value === "") continue; if (numeric.has(key)) { const number = Number(value); if (Number.isFinite(number)) input[key] = number; else input[key] = value; } else input[key] = value; }
  return input;
}

const researchTools = Object.freeze([
  { id: "opportunity-radar", title: "Opportunity Radar", subtitle: "Observed paired-session moves and explicit coverage gaps.", icon: "scope", status: "Available · evidence only", kind: "alpha", route: researchPrefix + "/radar" },
  { id: "constrained-screener", title: "Constrained Screener", subtitle: "Typed filters over saved public quotes; no recommendations.", icon: "line.3.horizontal.decrease", status: "Available · saved observations", kind: "alpha", route: researchPrefix + "/screener" },
  { id: "drawdown-stress", title: "Drawdown & Stress", subtitle: "Recorded peak-to-trough declines and explicitly modeled stress.", icon: "arrow.down.right", status: "Available · modeled scenarios", kind: "alpha", route: researchPrefix + "/drawdown" },
  { id: "correlation-matrix", title: "Correlation Matrix", subtitle: "Paired-observation relationships with matching dates and sources.", icon: "circle.grid.3x3", status: "Available · paired observations", kind: "alpha", route: researchPrefix + "/correlation" },
  { id: "dividend-calendar", title: "Dividend Calendar", subtitle: "Dated issuer notices and source evidence; missing notices stay missing.", icon: "calendar", status: "Source-dependent", kind: "documents", route: "/api/v1/documents?type=dividend_notice" },
  { id: "issuer-result-comparator", title: "Issuer Result Comparator", subtitle: "Matching-period, unit, currency and denominator comparisons only.", icon: "doc.on.doc", status: "Source-dependent", kind: "documents", route: "/api/v1/comparisons" },
  // Existing native Research Lab is retained as one additive library node.
  { id: "research-lab", title: "Research Lab", subtitle: "Open the existing Alpha research and market-overview experience.", icon: "books.vertical", status: "Available · existing view", kind: "library", route: "ResearchLab" }
]);

function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function text(value) { return typeof value === "string" ? value.trim() : value == null || typeof value === "object" ? "" : String(value).trim(); }
function nullable(value) { const normalized = text(value); return normalized || null; }
function httpUrl(value) { const normalized = nullable(value); if (!normalized) return null; try { const url = new URL(normalized); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; } }
function status(value, fallback = "missing") { return normalizeStatus(value || fallback); }
function dateOrNull(value) { const normalized = nullable(value); if (!normalized) return null; return Number.isFinite(Date.parse(normalized)) ? normalized : null; }
function limit(value) { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? Math.min(number, 100) : 10; }
function readOnly() { return { readOnly: true, noTradeAdvice: true, noPredictions: true, noUrgencyCues: true, noCelebrations: true }; }

function normalizeEdition(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {}; const metadata = source.metadata || {}; const id = nullable(source.id || source.documentId || metadata.documentId) || "research-edition"; const title = nullable(source.title) || "Research Lab"; const publishedAt = dateOrNull(source.publishedAt || source.date || metadata.publishedAt); const sourceUrl = httpUrl(source.sourceUrl || source.source?.url || metadata.sourceUrl); const sourceLabel = nullable(source.sourceLabel || source.source?.name || source.sourceName || metadata.title) || (sourceUrl ? new URL(sourceUrl).hostname : "Source not recorded");
  return { id, title, primaryInsight: nullable(source.primaryInsight || source.primaryFinding || source.insight) || "No dated public research edition is available.", publishedAt, sourceUrl, sourceLabel, authority: nullable(source.authority || metadata.authority), licenseStatus: nullable(source.licenseStatus || source.source?.licenseStatus || metadata.licenseStatus) || "unknown", status: status(source.status || metadata.status, publishedAt ? "curated" : "missing"), periodFrom: dateOrNull(source.periodFrom || metadata.periodFrom), periodTo: dateOrNull(source.periodTo || metadata.periodTo), currency: nullable(source.currency || metadata.currency), unit: nullable(source.unit || metadata.unit), denominator: nullable(source.denominator || metadata.denominator), documentId: nullable(source.documentId || metadata.documentId), ...readOnly() };
}
function normalizeFeatured(raw = {}) { const source = raw || {}; const kind = FEATURED_KINDS.includes(source.kind) ? source.kind : "research_tool"; return { id: nullable(source.id || source.documentId) || "featured", kind, title: nullable(source.title) || "Untitled", subtitle: nullable(source.subtitle || source.detail || source.primaryInsight) || "", date: dateOrNull(source.date || source.publishedAt || source.asOf), freshness: status(source.freshness || source.status, "missing"), sourceLabel: nullable(source.sourceLabel || source.source?.name || source.sourceName || (typeof source.source === "string" ? source.source : null) || source.authority) || "Source not recorded", sourceUrl: httpUrl(source.sourceUrl || source.url || source.source?.url), destination: nullable(source.destination || source.route), documentId: nullable(source.documentId), ...readOnly() }; }

async function researchEdition(options = {}) {
  const provider = options.editionProvider || options.researchProvider; let supplied = {}; if (typeof provider === "function") supplied = await provider(); else if (options.edition) supplied = options.edition; else if (options.hero) supplied = { hero: options.hero, featured: options.featured || [] };
  const heroRaw = supplied?.hero || supplied?.edition || supplied || {}; const hero = normalizeEdition(heroRaw); const featuredRaw = Array.isArray(supplied?.featured) ? supplied.featured : []; const featured = featuredRaw.map(normalizeFeatured); return { hero, featured, asOf: hero.publishedAt, status: hero.status, ...readOnly() };
}

async function researchLibrary(options = {}) { const tools = Array.isArray(options.tools) ? options.tools : researchTools; return { tools: tools.map((tool) => ({ id: tool.id, title: tool.title, subtitle: tool.subtitle, icon: tool.icon, status: tool.status, kind: tool.kind, route: tool.route ?? null, ...readOnly() })), asOf: null, status: "curated", ...readOnly() }; }

function metadataOf(result) { return result?.metadata || result?.provenance || {}; }
function normalizeSearchResult(raw = {}) {
  const metadata = metadataOf(raw); const provenance = raw.provenance || {}; const documentId = nullable(raw.documentId || metadata.documentId || provenance.documentId); const sourceUrl = httpUrl(metadata.sourceUrl || provenance.sourceUrl); const publishedAt = dateOrNull(metadata.publishedAt || provenance.publishedAt); const periodFrom = dateOrNull(metadata.periodFrom || provenance.periodFrom); const periodTo = dateOrNull(metadata.periodTo || provenance.periodTo);
  return { documentId, score: Number.isFinite(Number(raw.score)) ? Number(raw.score) : 0, snippet: text(raw.snippet || metadata.snippet), metadata: { documentId, userId: nullable(metadata.userId), sourceType: nullable(metadata.sourceType || provenance.sourceType), title: nullable(metadata.title) || "Untitled document", publishedAt, periodFrom, periodTo, currency: nullable(metadata.currency || provenance.currency), unit: nullable(metadata.unit || provenance.unit), denominator: nullable(metadata.denominator || provenance.denominator), status: status(metadata.status || provenance.status), sourceUrl, authority: nullable(metadata.authority || provenance.authority), licenseStatus: nullable(metadata.licenseStatus || provenance.licenseStatus) || "unknown", chunkId: nullable(metadata.chunkId || provenance.chunkId) || "", page: Number.isSafeInteger(metadata.page ?? provenance.page) ? (metadata.page ?? provenance.page) : null, sectionTitle: nullable(metadata.sectionTitle || provenance.sectionTitle), anchor: nullable(metadata.anchor), citation: nullable(metadata.citation), sourceKey: nullable(metadata.sourceKey), ingestedAt: dateOrNull(metadata.ingestedAt || provenance.ingestedAt), contentHash: nullable(metadata.contentHash || provenance.contentHash), extractionStatus: nullable(metadata.extractionStatus || provenance.extractionStatus), needsOcr: metadata.needsOcr === true, metadataLink: { documentId, metadataTable: "investor_documents", factsTable: "document_facts" } }, provenance: { sourceUrl, publishedAt, periodFrom, periodTo, authority: nullable(metadata.authority || provenance.authority), licenseStatus: nullable(metadata.licenseStatus || provenance.licenseStatus) || "unknown", sourceType: nullable(metadata.sourceType || provenance.sourceType), status: status(metadata.status || provenance.status), currency: nullable(metadata.currency || provenance.currency), unit: nullable(metadata.unit || provenance.unit), denominator: nullable(metadata.denominator || provenance.denominator), chunkId: nullable(metadata.chunkId || provenance.chunkId) || "", page: Number.isSafeInteger(metadata.page ?? provenance.page) ? (metadata.page ?? provenance.page) : null, sectionTitle: nullable(metadata.sectionTitle || provenance.sectionTitle), ingestedAt: dateOrNull(metadata.ingestedAt || provenance.ingestedAt), contentHash: nullable(metadata.contentHash || provenance.contentHash) }, ...readOnly() };
}

function validDateRange(from, to) { const a = from ? Date.parse(from) : null; const b = to ? Date.parse(to) : null; return (a == null || Number.isFinite(a)) && (b == null || Number.isFinite(b)) && (a == null || b == null || a <= b); }
function resultDate(metadata) { const value = metadata.publishedAt || metadata.periodTo || metadata.periodFrom; const time = value ? Date.parse(value) : NaN; return Number.isFinite(time) ? time : null; }
function filterResults(results, filters) {
  return results.filter((result) => { const metadata = metadataOf(result); const type = (metadata.sourceType || "").toLowerCase(); const source = [metadata.sourceKey, metadata.sourceType, metadata.sourceLabel, metadata.sourceUrl, metadata.title].filter(Boolean).join(" ").toLowerCase(); const date = resultDate(metadata);
    if (filters.status && (metadata.status || "missing").toLowerCase() !== filters.status.toLowerCase()) return false; if (filters.type && type !== filters.type.toLowerCase() && !type.includes(filters.type.toLowerCase())) return false; if (filters.source && !source.includes(filters.source.toLowerCase())) return false; if (filters.from && (date == null || date < Date.parse(filters.from))) return false; if (filters.to && (date == null || date > Date.parse(filters.to) + 86400000 - 1)) return false; return true; });
}

async function searchDocuments(query, options = {}) {
  const q = text(query); if (!q) return []; const filters = { status: nullable(options.status), type: nullable(options.type), source: nullable(options.source), from: nullable(options.from), to: nullable(options.to) }; if (filters.from || filters.to) { if (!validDateRange(filters.from, filters.to)) fail("Invalid date range."); }
  const adapter = options.vectorAdapter || options.adapter; if (!adapter || typeof adapter.searchDocuments !== "function") return [];
  // Public research route never trusts a query-string userId. Production wrappers
  // derive caller scope from an authenticated session; publicOnly remains safe.
  const userId = options.publicOnly === false && options.userId ? text(options.userId) : null; const max = limit(options.limit); const hasMetadataFilters = Object.values(filters).some(Boolean); const retrievalLimit = hasMetadataFilters ? 100 : max; const raw = await adapter.searchDocuments(q, userId, retrievalLimit); const results = Array.isArray(raw) ? raw : [];
  const normalized = filterResults(results.map(normalizeSearchResult), filters); const publicOnly = options.publicOnly !== false; return normalized.filter((row) => { const owner = row.metadata.userId; if (owner == null || owner === "") return true; return !publicOnly && userId !== null && owner === userId; }).slice(0, max);
}

async function handle({ path, method = "GET", url, vectorAdapter = new LocalVectorAdapter(), adapter, researchHandler = research.handle, ...options } = {}) {
  if (method !== "GET") fail("Research shell endpoints are read-only.", 405); const pathname = (url ? new URL(url, "http://localhost").pathname : String(path || "").split("?")[0]).replace(/\/+$/, "") || "/"; const searchParams = url ? new URL(url, "http://localhost").searchParams : new URLSearchParams(String(path || "").split("?")[1] || ""); const routePrefix = options.researchPrefix || researchPrefix;
  if (pathname === researchEditionPath) { const result = await researchEdition(options); return { status: 200, body: result, headers: noStore }; }
  if (pathname === routePrefix + "/library") { const result = await researchLibrary(options); return { status: 200, body: result, headers: noStore }; }
  if (pathname === documentSearchPath || pathname === "/api/v1/search/documents/") { const query = searchParams.get("q") || searchParams.get("query") || ""; const result = await searchDocuments(query, { ...options, vectorAdapter: adapter || vectorAdapter, userId: options.userId, publicOnly: options.publicOnly !== false, limit: searchParams.get("limit") || options.limit || 10, status: searchParams.get("status"), type: searchParams.get("type"), source: searchParams.get("source"), from: searchParams.get("from"), to: searchParams.get("to") }); return { status: 200, body: result, headers: noStore }; }
  if (pathname.startsWith(routePrefix + "/") && pathname.slice(routePrefix.length + 1)) {
    const tool = decodeURIComponent(pathname.slice(routePrefix.length + 1)); if (tool === "library") fail("Unknown research tool.", 404); const report = await researchHandler({ path: pathname, method: "GET", trusted: options.trusted ?? false, readBody: options.readBody || (async () => queryInput(searchParams)), load: options.load || (async () => ({})), ...(options.researchOptions || {}), readOnlyGet: true, userId: options.userId }); return { status: 200, body: report, headers: noStore };
  }
  return null;
}

module.exports = { researchPrefix, researchEditionPath, researchLibraryPath, documentSearchPath, researchTools, researchEdition, researchLibrary, searchDocuments, normalizeSearchResult, normalizeEdition, handle, STATUSES, FEATURED_KINDS, noStore };
