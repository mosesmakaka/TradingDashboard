/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/document-desk.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const prefix = "/api/v1/documents";
const briefingPrefix = "/api/v1/briefings";
const comparisonPrefix = "/api/v1/comparisons";
const seedKey = "document_desk_seed_v1";
const notice = "Curated sample fixture. Values are synthetic and were not fetched from NSE, CBK or any broker. Do not treat this as investor advice or an issuer filing.";

function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }

function number(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function rounded(value) {
  const n = number(value);
  return n === null ? null : Math.round((n + Number.EPSILON) * 100) / 100;
}

function asArray(value) { return Array.isArray(value) ? value : []; }

function utcDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(value + "T00:00:00.000Z");
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return null;
  return timestamp / 86400000;
}

function comparableFactPeriods(base, compare) {
  const baseFrom = utcDay(base.periodFrom);
  const baseTo = utcDay(base.periodTo);
  const compareFrom = utcDay(compare.periodFrom);
  const compareTo = utcDay(compare.periodTo);
  if (baseFrom === null || baseTo === null || compareFrom === null || compareTo === null
    || baseFrom > baseTo || compareFrom > compareTo || compareTo >= baseFrom) return false;
  return Math.abs((baseTo - baseFrom) - (compareTo - compareFrom)) <= 1;
}

function duplicateFactMetrics(facts) {
  const seen = new Set();
  const duplicates = new Set();
  for (const fact of facts) {
    if (seen.has(fact.metric)) duplicates.add(fact.metric);
    seen.add(fact.metric);
  }
  return duplicates;
}

function normalizeFixture(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("The document desk fixture is invalid.", 503);
  const documents = asArray(raw.documents).map((document) => ({
    id: String(document.id || ""),
    sourceKey: String(document.sourceKey || ""),
    ticker: String(document.ticker || ""),
    issuer: String(document.issuer || ""),
    title: String(document.title || ""),
    type: String(document.type || "report"),
    publishedAt: String(document.publishedAt || ""),
    periodFrom: String(document.periodFrom || ""),
    periodTo: String(document.periodTo || ""),
    currency: String(document.currency || "KES"),
    unit: String(document.unit || ""),
    denominator: String(document.denominator || ""),
    status: String(document.status || "unavailable"),
    sourceUrl: String(document.sourceUrl || ""),
    summary: String(document.summary || ""),
    citation: String(document.citation || ""),
    facts: asArray(document.facts).map((fact) => ({
      metric: String(fact.metric || ""),
      value: number(fact.value),
      unit: String(fact.unit || document.unit || ""),
      denominator: String(fact.denominator || document.denominator || ""),
      periodFrom: String(fact.periodFrom || document.periodFrom || ""),
      periodTo: String(fact.periodTo || document.periodTo || ""),
      status: String(fact.status || document.status || "unavailable"),
      citation: String(fact.citation || document.citation || "")
    })).filter((fact) => fact.metric && fact.value !== null)
  })).filter((document) => document.id);
  const briefings = asArray(raw.briefings).map((briefing) => ({
    id: String(briefing.id || ""),
    scope: String(briefing.scope || "today"),
    asOf: String(briefing.asOf || ""),
    status: String(briefing.status || "unavailable"),
    items: asArray(briefing.items).map((item) => ({
      id: String(item.id || ""),
      kind: String(item.kind || "document"),
      headline: String(item.headline || ""),
      detail: String(item.detail || ""),
      documentIds: asArray(item.documentIds).map(String),
      publishedAt: String(item.publishedAt || ""),
      freshness: String(item.freshness || briefing.status || "unavailable")
    }))
  })).filter((briefing) => briefing.id);
  return {
    version: 1,
    status: String(raw.status || "sample"),
    generatedAt: String(raw.generatedAt || ""),
    asOf: String(raw.asOf || ""),
    notice: String(raw.notice || notice),
    sources: asArray(raw.sources).map((source) => ({
      key: String(source.key || ""),
      name: String(source.name || ""),
      url: String(source.url || ""),
      authority: String(source.authority || "unverified"),
      licenseStatus: String(source.licenseStatus || "verify-before-production"),
      status: String(source.status || "unavailable")
    })).filter((source) => source.key),
    documents,
    briefings
  };
}

async function persist(run, raw) {
  const data = normalizeFixture(raw);
  const stamp = Date.now();
  const meta = {
    version: data.version,
    status: data.status,
    generatedAt: data.generatedAt,
    asOf: data.asOf,
    notice: data.notice,
    seededAt: stamp
  };
  await run("INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)", seedKey, JSON.stringify(meta));
  for (const source of data.sources) {
    await run("INSERT OR IGNORE INTO document_sources (key, name, url, authority, license_status, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      source.key, source.name, source.url, source.authority, source.licenseStatus, source.status, data.generatedAt || "");
  }
  for (const document of data.documents) {
    await run("INSERT OR IGNORE INTO investor_documents (id, source_key, ticker, issuer, title, type, published_at, period_from, period_to, currency, unit, denominator, status, source_url, body_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      document.id, document.sourceKey, document.ticker, document.issuer, document.title, document.type,
      document.publishedAt, document.periodFrom, document.periodTo, document.currency, document.unit,
      document.denominator, document.status, document.sourceUrl, JSON.stringify(document), stamp);
    for (const fact of document.facts) {
      await run("INSERT OR IGNORE INTO document_facts (document_id, metric, value, unit, denominator, period_from, period_to, status, citation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        document.id, fact.metric, fact.value, fact.unit, fact.denominator, fact.periodFrom, fact.periodTo, fact.status, fact.citation);
    }
  }
  for (const briefing of data.briefings) {
    await run("INSERT OR IGNORE INTO document_briefings (id, scope, as_of, body_json, created_at) VALUES (?, ?, ?, ?, ?)",
      briefing.id, briefing.scope, briefing.asOf, JSON.stringify(briefing), stamp);
  }
  return data;
}

function fromRows({ rows, meta }) {
  const sourceRows = rows.sources || [];
  const documentRows = rows.documents || [];
  const factRows = rows.facts || [];
  const briefingRows = rows.briefings || [];
  const factsByDocument = new Map();
  for (const row of factRows) {
    const list = factsByDocument.get(row.document_id) || [];
    list.push({
      metric: row.metric,
      value: number(row.value),
      unit: row.unit || "",
      denominator: row.denominator || "",
      periodFrom: row.period_from || "",
      periodTo: row.period_to || "",
      status: row.status || "unavailable",
      citation: row.citation || ""
    });
    factsByDocument.set(row.document_id, list);
  }
  const documents = documentRows.map((row) => {
    const body = JSON.parse(row.body_json);
    return { ...body, facts: factsByDocument.get(row.id) || body.facts || [] };
  });
  const sourceMap = new Map(sourceRows.map((row) => [row.key, {
    key: row.key,
    name: row.name,
    url: row.url,
    authority: row.authority,
    licenseStatus: row.license_status,
    status: row.status
  }]));
  return {
    version: 1,
    status: meta?.status || "unavailable",
    generatedAt: meta?.generatedAt || "",
    asOf: meta?.asOf || "",
    notice: meta?.notice || notice,
    sources: sourceMap.size ? Array.from(sourceMap.values()) : documents.map((document) => sourceMap.get(document.sourceKey)).filter(Boolean),
    documents,
    briefings: briefingRows.map((row) => JSON.parse(row.body_json))
  };
}

function listDocuments(data, url) {
  const ticker = (url.searchParams.get("ticker") || "").toUpperCase();
  const type = (url.searchParams.get("type") || "").toLowerCase();
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
  const documents = data.documents.filter((document) =>
    (!ticker || document.ticker.toUpperCase() === ticker) && (!type || document.type.toLowerCase() === type)
  ).slice(0, limit).map((document) => ({
    ...document,
    factCount: document.facts.length,
    hasFacts: document.facts.length > 0
  }));
  return {
    version: 1,
    status: data.status,
    notice: data.notice,
    asOf: data.asOf,
    generatedAt: data.generatedAt,
    sources: data.sources,
    documents,
    count: documents.length
  };
}

function findDocument(data, id) {
  return data.documents.find((document) => document.id === id) || null;
}

function compareDocuments(data, baseId, compareId) {
  if (!baseId || !compareId) fail("Choose two documents to compare.");
  const base = findDocument(data, baseId);
  const compare = findDocument(data, compareId);
  if (!base || !compare) fail("One or both documents are unavailable.", 404);
  if (base.id === compare.id) fail("Choose two different documents.");
  const rows = [];
  const reasons = [];
  if (base.currency !== compare.currency) {
    reasons.push("Currencies differ; comparison was not run.");
  }
  const baseFrom = utcDay(base.periodFrom);
  const baseTo = utcDay(base.periodTo);
  const compareFrom = utcDay(compare.periodFrom);
  const compareTo = utcDay(compare.periodTo);
  const documentPeriodsAligned = baseFrom !== null && baseTo !== null && compareFrom !== null && compareTo !== null
    && baseFrom <= baseTo && compareFrom <= compareTo && compareTo < baseFrom;
  let periodsAligned = documentPeriodsAligned;
  const ambiguousMetrics = Array.from(new Set([
    ...duplicateFactMetrics(base.facts),
    ...duplicateFactMetrics(compare.facts)
  ])).sort();
  if (ambiguousMetrics.length) {
    reasons.push("Duplicate fact metrics (" + ambiguousMetrics.join(", ") + ") make the comparison ambiguous; no rows were calculated.");
  }
  const byMetric = new Map(base.facts.map((fact) => [fact.metric, fact]));
  for (const fact of documentPeriodsAligned ? compare.facts : []) {
    const previous = byMetric.get(fact.metric);
    if (!previous) continue;
    if (!comparableFactPeriods(previous, fact)) {
      periodsAligned = false;
      reasons.push(fact.metric + ": fact periods differ or are invalid; comparison was not run.");
      continue;
    }
    if (previous.unit !== fact.unit) {
      reasons.push(fact.metric + ": units differ (" + previous.unit + " vs " + fact.unit + ").");
      continue;
    }
    if (previous.status !== fact.status || (fact.denominator || "") !== (previous.denominator || "")) {
      reasons.push(fact.metric + ": evidence states, periods or denominators differ (" +
        previous.status + "/" + previous.denominator + " vs " + fact.status + "/" + fact.denominator + ").");
      continue;
    }
    const absolute = rounded(fact.value - previous.value);
    rows.push({
      metric: fact.metric,
      unit: fact.unit,
      denominator: fact.denominator || "",
      basePeriodFrom: previous.periodFrom,
      basePeriodTo: previous.periodTo,
      comparePeriodFrom: fact.periodFrom,
      comparePeriodTo: fact.periodTo,
      base: previous.value,
      compare: fact.value,
      absolute,
      changePct: previous.value === 0 ? null : rounded((absolute / Math.abs(previous.value)) * 100),
      status: previous.status,
      citation: [previous.citation, fact.citation].filter(Boolean).join(" · ")
    });
  }
  if (!documentPeriodsAligned) reasons.push("Document periods do not align; no fact comparison was run.");
  if (ambiguousMetrics.length || reasons.some((reason) => reason.includes("differ"))) rows.length = 0;
  if (!rows.length) reasons.push("No comparable facts with matching units, evidence states and denominators.");
  return {
    version: 1,
    id: baseId + "__" + compareId,
    status: rows.length ? (base.status === "sample" && compare.status === "sample" ? "sample" : "curated") : "unavailable",
    notice: data.notice,
    base: { id: base.id, title: base.title, periodFrom: base.periodFrom, periodTo: base.periodTo, sourceUrl: base.sourceUrl },
    compare: { id: compare.id, title: compare.title, periodFrom: compare.periodFrom, periodTo: compare.periodTo, sourceUrl: compare.sourceUrl },
    currency: base.currency === compare.currency ? base.currency : null,
    periodsAligned,
    rows,
    reasons,
    createdAt: new Date().toISOString()
  };
}

function handle({ path, method, data, url }) {
  if (method !== "GET") fail("Use GET for document desk requests.", 405);
  const requestUrl = url || new URL("http://localhost" + path);
  const requestPath = String(path).split("?")[0];
  if (requestPath === briefingPrefix || requestPath.startsWith(briefingPrefix + "/")) {
    const scope = (requestUrl.searchParams.get("scope") || "today").toLowerCase();
    const briefing = data.briefings.find((item) => item.scope === scope);
    if (!briefing) fail("No curated briefing is available for that scope.", 404);
    return {
      status: 200,
      body: {
        version: 1,
        status: briefing.status,
        notice: data.notice,
        asOf: data.asOf,
        generatedAt: data.generatedAt,
        briefing
      }
    };
  }
  if (requestPath === comparisonPrefix) {
    const comparison = compareDocuments(data,
      requestUrl.searchParams.get("base") || "",
      requestUrl.searchParams.get("compare") || "");
    return { status: 200, body: comparison };
  }
  if (requestPath === prefix) {
    return { status: 200, body: listDocuments(data, requestUrl) };
  }
  if (requestPath.startsWith(prefix + "/")) {
    const suffix = decodeURIComponent(requestPath.slice(prefix.length + 1));
    const [id, resource] = suffix.split("/");
    const document = findDocument(data, id);
    if (!document) fail("Document not found.", 404);
    if (resource === "facts") {
      return { status: 200, body: {
        version: 1, status: document.status, notice: data.notice, documentId: document.id,
        currency: document.currency, unit: document.unit, facts: document.facts
      } };
    }
    if (resource) fail("Unknown document resource.", 404);
    return { status: 200, body: { version: 1, status: document.status, notice: data.notice, document } };
  }
  fail("Unknown document desk endpoint.", 404);
}

module.exports = {
  prefix, briefingPrefix, comparisonPrefix, seedKey, notice,
  normalizeFixture, persist, fromRows, compareDocuments, handle
};
