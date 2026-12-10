/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/intelligence-growth.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

// Intelligence growth orchestrator for the Central Intelligence growth engine.
//
// It consumes document metadata (Agent 1 document desk), vector search results
// (Agent 4) and briefing results (Agent 3), then generates evidence-bound
// insights, scores them for accuracy, detects contradictions and propagates
// live freshness. It produces Insight structs for the native UI (Agent 2) and
// AccuracyReport structs for the coordination director (Agent 6).
//
// Private portfolio reasoning is on-device only: portfolio_drift insights are
// computed from the caller-supplied local portfolio snapshot. Hosted inference
// (when wired by Agent 3) receives public document facts only. This module
// performs no network access and no hosted AI calls.

const {
  insightTypes,
  listInsightTypes,
  getInsightType,
  headlineFor,
  summaryFor,
  containsAdvice,
  adviceVerbsIn
} = require("./insight-catalog.js");
const {
  validateComparison,
  changePercent,
  changeAbsolute,
  directionOf,
  evidenceCoverage,
  scoreConfidence,
  detectContradictions,
  noHallucinationGuard,
  freshnessFor
} = require("./accuracy-engine.js");
const {
  propagateLiveStatus,
  refreshReadiness,
  incrementalDiff
} = require("./live-pipeline.js");

function stableId(namespace, parts) {
  const payload = namespace + "|" + parts.join("|");
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    hash = ((hash << 5) - hash) + payload.charCodeAt(i);
    hash |= 0;
  }
  return "insight_" + namespace + "_" + Math.abs(hash);
}

function dateKey(value) {
  return value && typeof value === "string" ? value.slice(0, 10) : null;
}

function isReported(fact) {
  const state = String(fact && fact.status || "").toLowerCase();
  return state === "reported";
}

function isSample(fact) {
  const state = String(fact && fact.status || "").toLowerCase();
  return state === "sample" || state === "estimated";
}

function missingState(fact) {
  const state = String(fact && fact.status || "").toLowerCase();
  return state === "missing" || state === "unavailable" || state === "stale";
}

// Map a document to an evidence-chain entry carrying full provenance.
function evidenceEntry(document) {
  return {
    documentId: document.id || null,
    title: document.title || "",
    sourceKey: document.sourceKey || null,
    sourceType: document.sourceType || null,
    sourceUrl: document.sourceUrl || null,
    authority: document.authority || null,
    licenseStatus: document.licenseStatus || null,
    publishedAt: dateKey(document.publishedAt),
    periodFrom: dateKey(document.periodFrom),
    periodTo: dateKey(document.periodTo),
    currency: document.currency || null,
    unit: document.unit || null,
    denominator: document.denominator || null,
    status: document.status || "unavailable"
  };
}

function factEntry(fact, document) {
  return {
    metric: fact.metric || null,
    value: fact.value,
    unit: fact.unit || document.unit || null,
    denominator: fact.denominator || document.denominator || null,
    periodFrom: dateKey(fact.periodFrom || document.periodFrom),
    periodTo: dateKey(fact.periodTo || document.periodTo),
    status: fact.status || document.status || "unavailable",
    citation: fact.citation || document.citation || "",
    documentId: document.id || null,
    sourceUrl: document.sourceUrl || null
  };
}

function documentSourceTitle(documents, documentId) {
  const doc = documents.find((d) => d.id === documentId);
  return doc ? (doc.title || "") : "";
}

function newestPublishedAt(documents) {
  let newest = null;
  for (const document of documents) {
    const ms = document.publishedAt ? Date.parse(document.publishedAt) : null;
    if (Number.isFinite(ms) && (newest === null || ms > newest)) newest = ms;
  }
  return newest === null ? null : new Date(newest).toISOString().slice(0, 10);
}

function documentBySourceKey(documents, sourceKey) {
  return documents.filter((d) => d.sourceKey === sourceKey);
}

function sortDocumentsByPeriod(documents) {
  return [...documents].sort((a, b) => {
    const aMs = a.periodTo ? Date.parse(a.periodTo) : 0;
    const bMs = b.periodTo ? Date.parse(b.periodTo) : 0;
    return bMs - aMs;
  });
}

// Build an Insight struct from a candidate, scoring it and attaching provenance.
function buildInsight({ id, typeId, headline, summary, evidenceDocuments, facts,
  missingEvidence, staleEvidence, now, documents }) {
  const type = getInsightType(typeId);
  const evidenceChain = evidenceDocuments.map(evidenceEntry);
  const publishedAt = newestPublishedAt(evidenceDocuments);
  const sourceUrl = evidenceDocuments.length ? (evidenceDocuments[0].sourceUrl || null) : null;

  const allReported = evidenceDocuments.every((d) => isReported({ status: d.status }));
  const anySample = evidenceDocuments.some((d) => isSample({ status: d.status }));
  const states = evidenceDocuments.map((d) => d.status || "unavailable");
  const authority = evidenceDocuments.length ? (evidenceDocuments[0].authority || "unverified") : "unverified";

  const confidenceInput = {
    evidenceCount: evidenceDocuments.length,
    evidenceMinimum: type ? type.evidenceMinimum : 0,
    allAligned: true, // validated before build
    states,
    periodAligned: true,
    unitAligned: true,
    denominatorAligned: true,
    authority,
    sampleLabelled: anySample
  };
  const confidence = scoreConfidence(confidenceInput);

  const head = containsAdvice(headline) ? null : headline;
  const sum = containsAdvice(summary) ? null : summary;
  if (head === null || sum === null) {
    return { skipped: true, reason: "Headline or summary contains reserved advice vocabulary.", typeId };
  }

  const insight = {
    id,
    type: typeId,
    typeName: type ? type.name : typeId,
    headline: head,
    summary: sum,
    evidenceChain,
    confidence: confidence.level,
    confidenceReasons: confidence.reasons,
    freshness: null, // stamped later by propagateLiveStatus
    sourceUrl,
    publishedAt,
    missingEvidence: Array.isArray(missingEvidence) ? missingEvidence : [],
    staleEvidence: Array.isArray(staleEvidence) ? staleEvidence : [],
    generatedAt: new Date(now).toISOString(),
    status: confidence.level === "unavailable" ? "unavailable" : "curated"
  };
  return { insight, confidence };
}

function groupDocumentsByTicker(documents) {
  const byTicker = new Map();
  for (const document of documents) {
    const ticker = String(document.ticker || "").toUpperCase();
    if (!ticker) continue;
    const list = byTicker.get(ticker) || [];
    list.push(document);
    byTicker.set(ticker, list);
  }
  return byTicker;
}

function findFact(documents, metric) {
  const lowered = String(metric).toLowerCase();
  for (const document of documents) {
    for (const fact of document.facts || []) {
      if (String(fact.metric || "").toLowerCase() === lowered && isFiniteNumberCheck(fact.value)) {
        return { document, fact };
      }
    }
  }
  return null;
}

function isFiniteNumberCheck(value) {
  return typeof value === "number" && Number.isFinite(value);
}

// --- Insight generators -----------------------------------------------------

function generateIssuerComparisonInsights(documents, now) {
  const results = [];
  const byTicker = groupDocumentsByTicker(documents);
  const eligibleTypes = ["annual_result", "interim_result", "financial_statement", "results"];

  for (const [ticker, docs] of byTicker) {
    const financialDocs = docs.filter((d) => eligibleTypes.includes(String(d.type || "").toLowerCase()));
    if (financialDocs.length < 2) continue;

    const sorted = sortDocumentsByPeriod(financialDocs);
    const base = sorted[0];   // most recent period
    const compare = sorted[1]; // prior period

    // Use revenue as the anchor metric; fall back to the first shared metric.
    const baseMetrics = new Map((base.facts || []).map((f) => [String(f.metric || "").toLowerCase(), f]));
    let anchorFact = null;
    let anchorMetric = "revenue";
    if (baseMetrics.has("revenue")) anchorFact = baseMetrics.get("revenue");
    else {
      for (const [metric] of baseMetrics) {
        const other = (compare.facts || []).find((f) => String(f.metric || "").toLowerCase() === metric);
        if (other) { anchorFact = baseMetrics.get(metric); anchorMetric = metric; break; }
      }
    }
    if (!anchorFact) continue;

    const compareFact = (compare.facts || []).find((f) => String(f.metric || "").toLowerCase() === anchorMetric);
    if (!compareFact) continue;

    // No-hallucination guard: refuse mismatched period/unit/denominator/currency.
    const guard = noHallucinationGuard(
      { ...anchorFact, documentId: base.id, currency: base.currency, unit: base.unit, denominator: base.denominator },
      { ...compareFact, documentId: compare.id, currency: compare.currency, unit: compare.unit, denominator: compare.denominator }
    );
    if (!guard.allowed) {
      results.push({
        skipped: true, typeId: "issuer_result_comparison", ticker,
        reason: guard.reason,
        missingEvidence: [{ metric: anchorMetric, reason: guard.reason }],
        evidenceDocuments: [base, compare]
      });
      continue;
  }

    const validation = validateComparison(
      { ...anchorFact, periodFrom: base.periodFrom, periodTo: base.periodTo, currency: base.currency, unit: base.unit, denominator: base.denominator },
      { ...compareFact, periodFrom: compare.periodFrom, periodTo: compare.periodTo, currency: compare.currency, unit: compare.unit, denominator: compare.denominator }
    );
    if (!validation.ok) {
      results.push({
        skipped: true, typeId: "issuer_result_comparison", ticker,
        reason: validation.reasons.join(" "),
        missingEvidence: [{ metric: anchorMetric, reason: validation.reasons.join(" ") }],
        evidenceDocuments: [base, compare]
      });
      continue;
    }

    const pct = changePercent(anchorFact, compareFact);
    const absolute = changeAbsolute(anchorFact, compareFact);
    const dir = directionOf(pct);
    const changePct = pct === null ? "unavailable" : Math.abs(pct);
    const changeString = pct === null ? "unavailable" : (pct > 0 ? "+" : "") + pct;

    const values = {
      ticker,
      metric: anchorMetric,
      changePct,
      change: changeString,
      direction: dir,
      basePeriod: dateKey(base.periodFrom) + " to " + dateKey(base.periodTo),
      comparePeriod: dateKey(compare.periodFrom) + " to " + dateKey(compare.periodTo),
      baseValue: anchorFact.value,
      compareValue: compareFact.value,
      absoluteChange: absolute === null ? "unavailable" : absolute,
      unit: anchorFact.unit || base.unit,
      denominator: anchorFact.denominator || base.denominator,
      currency: base.currency || "KES",
      baseStatus: anchorFact.status,
      compareStatus: compareFact.status,
      sourceTitle: documentSourceTitle(documents, base.id),
      sourceUrl: base.sourceUrl || null,
      publishedAt: dateKey(base.publishedAt)
    };

    const headline = headlineFor("issuer_result_comparison", values);
    const summary = summaryFor("issuer_result_comparison", values);

    const missingEvidence = [];
    const staleEvidence = [];
    if (anchorFact.status === "sample" || compareFact.status === "sample") {
      missingEvidence.push({ metric: anchorMetric, reason: "One or both figures are labelled sample; not a published filing." });
    }
    if (base.status === "stale" || compare.status === "stale") {
      staleEvidence.push({ documentId: base.id, reason: "Source document is past its freshness threshold." });
    }

    const id = stableId("issuer-comparison", [ticker, anchorMetric, dateKey(base.periodTo), dateKey(compare.periodTo)]);
    results.push(buildInsight({
      id, typeId: "issuer_result_comparison", headline, summary,
      evidenceDocuments: [base, compare], facts: [anchorFact, compareFact],
      missingEvidence, staleEvidence, now, documents
    }));
  }
  return results;
}

function generateCbkRateWatchInsights(documents, now) {
  const results = [];
  const cbkDocs = documents.filter((d) =>
    String(d.sourceKey || "").startsWith("cbk") ||
    String(d.type || "").toLowerCase().includes("bulletin") ||
    String(d.type || "").toLowerCase().includes("monetary")
  );
  if (cbkDocs.length === 0) return results;

  const latest = sortDocumentsByPeriod(cbkDocs)[0];
  const rateFact = (latest.facts || []).find((f) => String(f.metric || "").toLowerCase() === "central_bank_rate");
  if (!rateFact) {
    results.push({
      skipped: true, typeId: "cbk_rate_watch",
      reason: "No central_bank_rate fact found in any indexed CBK document.",
      missingEvidence: [{ metric: "central_bank_rate", reason: "No CBK rate fact indexed." }],
      evidenceDocuments: [latest]
    });
    return results;
  }

  const values = {
    verb: isReported(rateFact) ? "held at" : "reported at",
    value: rateFact.value,
    unit: rateFact.unit || latest.unit,
    denominator: rateFact.denominator || latest.denominator,
    sourceTitle: latest.title || "CBK bulletin",
    publishedAt: dateKey(latest.publishedAt),
    periodFrom: dateKey(latest.periodFrom),
    periodTo: dateKey(latest.periodTo),
    sourceUrl: latest.sourceUrl || null
  };
  const headline = headlineFor("cbk_rate_watch", values);
  const summary = summaryFor("cbk_rate_watch", values);

  const missingEvidence = [];
  const staleEvidence = [];
  if (isSample(rateFact)) missingEvidence.push({ metric: "central_bank_rate", reason: "Rate is labelled sample or estimated." });
  if (latest.status === "stale") staleEvidence.push({ documentId: latest.id, reason: "CBK bulletin is past its freshness threshold." });

  const id = stableId("cbk-rate", [dateKey(latest.periodTo)]);
  results.push(buildInsight({
    id, typeId: "cbk_rate_watch", headline, summary,
    evidenceDocuments: [latest], facts: [rateFact],
    missingEvidence, staleEvidence, now, documents
  }));
  return results;
}

function generateDividendNoticeInsights(documents, now, portfolioHoldings) {
  const results = [];
  const byTicker = groupDocumentsByTicker(documents);

  for (const [ticker, docs] of byTicker) {
    const dividendDoc = docs.find((d) =>
      (d.facts || []).some((f) => String(f.metric || "").toLowerCase() === "dividend_per_share")
    );
    if (!dividendDoc) continue;

    const fact = (dividendDoc.facts || []).find((f) => String(f.metric || "").toLowerCase() === "dividend_per_share");
    if (!fact || !isFiniteNumberCheck(fact.value)) continue;

    let holdingCount = 0;
    let holdingLabel = "holdings";
    if (Array.isArray(portfolioHoldings)) {
      const hits = portfolioHoldings.filter((h) => String(h.ticker || "").toUpperCase() === ticker);
      holdingCount = hits.length;
      holdingLabel = holdingCount === 1 ? "holding" : "holdings";
    }

    const values = {
      ticker,
      issuer: dividendDoc.issuer || ticker,
      value: fact.value,
      unit: fact.unit || dividendDoc.unit,
      exDate: fact.periodTo || dividendDoc.periodTo || "unavailable",
      holdingCount,
      holdingLabel,
      periodFrom: dateKey(dividendDoc.periodFrom),
      periodTo: dateKey(dividendDoc.periodTo),
      sourceTitle: dividendDoc.title || "Dividend notice",
      publishedAt: dateKey(dividendDoc.publishedAt),
      sourceUrl: dividendDoc.sourceUrl || null
    };
    const headline = headlineFor("dividend_notice", values);
    const summary = summaryFor("dividend_notice", values);

    const missingEvidence = [];
    const staleEvidence = [];
    if (isSample(fact)) missingEvidence.push({ metric: "dividend_per_share", reason: "Dividend is labelled sample or estimated." });
    if (!values.exDate || values.exDate === "unavailable") missingEvidence.push({ metric: "dividend_per_share", reason: "Ex-date not available in the indexed fact." });
    if (dividendDoc.status === "stale") staleEvidence.push({ documentId: dividendDoc.id, reason: "Dividend document is past its freshness threshold." });

    const id = stableId("dividend", [ticker, dateKey(dividendDoc.periodTo)]);
    results.push(buildInsight({
      id, typeId: "dividend_notice", headline, summary,
      evidenceDocuments: [dividendDoc], facts: [fact],
      missingEvidence, staleEvidence, now, documents
    }));
  }
  return results;
}

function generatePortfolioDriftInsight(portfolioHoldings, priorValuation, now) {
  // On-device only. Never calls hosted AI. If no portfolio evidence, report missing.
  if (!Array.isArray(portfolioHoldings) || portfolioHoldings.length === 0) {
    return [{
      skipped: true, typeId: "portfolio_drift",
      reason: "No on-device portfolio valuation evidence available.",
      missingEvidence: [{ metric: "portfolio_holding_weight", reason: "No portfolio holdings provided." }],
      evidenceDocuments: []
    }];
  }
  if (!priorValuation || !Array.isArray(priorValuation)) {
    return [{
      skipped: true, typeId: "portfolio_drift",
      reason: "No prior valuation available to compute drift.",
      missingEvidence: [{ metric: "portfolio_holding_weight", reason: "Prior valuation snapshot missing." }],
      evidenceDocuments: portfolioHoldings.map((h) => ({ id: "holding_" + h.ticker, title: h.ticker, status: "reported", sourceUrl: null, publishedAt: null, periodFrom: null, periodTo: null, currency: null, unit: null, denominator: null }))
    }];
  }

  const results = [];
  const currentByTicker = new Map();
  for (const h of portfolioHoldings) {
    currentByTicker.set(String(h.ticker || "").toUpperCase(), h);
  }
  const priorByTicker = new Map();
  for (const h of priorValuation) {
    priorByTicker.set(String(h.ticker || "").toUpperCase(), h);
  }

  for (const [ticker, current] of currentByTicker) {
    const prior = priorByTicker.get(ticker);
    if (!prior) continue;
    const currentWeight = isFiniteNumberCheck(current.weightPct) ? current.weightPct : null;
    const priorWeight = isFiniteNumberCheck(prior.weightPct) ? prior.weightPct : null;
    if (currentWeight === null || priorWeight === null) continue;

    const driftPct = Math.round((currentWeight - priorWeight + Number.EPSILON) * 100) / 100;
    const driftVerb = driftPct > 0 ? "rose" : driftPct < 0 ? "fell" : "was unchanged";
    const driftDirection = driftPct > 0 ? "increase" : driftPct < 0 ? "decrease" : "no change";

    const values = {
      ticker,
      driftVerb,
      baseWeightPct: priorWeight,
      currentWeightPct: currentWeight,
      baseDate: prior.asOf || "previous valuation",
      currentDate: current.asOf || "latest valuation",
      driftPct: Math.abs(driftPct),
      driftDirection,
      shareChange: current.shares && prior.shares ? (current.shares > prior.shares ? "increased" : current.shares < prior.shares ? "decreased" : "unchanged") : "unavailable",
      priceChange: current.price && prior.price ? (current.price > prior.price ? "increased" : current.price < prior.price ? "decreased" : "unchanged") : "unavailable",
      sourceTitle: "On-device portfolio valuation",
      publishedAt: current.asOf || null,
      sourceUrl: null
    };
    const headline = headlineFor("portfolio_drift", values);
    const summary = summaryFor("portfolio_drift", values);

    const missingEvidence = [];
    if (current.shares === undefined || prior.shares === undefined) missingEvidence.push({ metric: "share_count", reason: "Share count unavailable for one valuation." });
    if (current.price === undefined || prior.price === undefined) missingEvidence.push({ metric: "price", reason: "Price unavailable for one valuation." });

    const id = stableId("portfolio-drift", [ticker]);
    results.push(buildInsight({
      id, typeId: "portfolio_drift", headline, summary,
      evidenceDocuments: [],
      facts: [],
      missingEvidence, staleEvidence: [], now, documents: []
    }));
  }
  return results;
}

function generateEvidenceGapAlerts(documents, expected, now) {
  // expected: [{ ticker, documentType, periodTo }] describing documents the
  // caller expects to be indexed. Reports each one absent from the index.
  const results = [];
  const presentKeys = new Set();
  for (const document of documents) {
    presentKeys.add(String(document.ticker || "").toUpperCase() + "|" + String(document.type || "").toLowerCase() + "|" + dateKey(document.periodTo));
  }

  for (const exp of expected || []) {
    const key = String(exp.ticker || "").toUpperCase() + "|" + String(exp.documentType || "").toLowerCase() + "|" + dateKey(exp.periodTo);
    if (presentKeys.has(key)) continue;
    const values = {
      documentType: exp.documentType || "document",
      tickerOrIssuer: exp.ticker || "issuer",
      periodEnd: dateKey(exp.periodTo) || "unavailable",
      periodFrom: dateKey(exp.periodFrom) || "unavailable",
      periodTo: dateKey(exp.periodTo) || "unavailable",
      checkedAt: new Date(now).toISOString(),
      sourceUrl: null,
      sourceName: "document desk index"
    };
    const headline = headlineFor("evidence_gap_alert", values);
    const summary = summaryFor("evidence_gap_alert", values);

    const id = stableId("evidence-gap", [exp.ticker || "", exp.documentType || "", dateKey(exp.periodTo) || ""]);
    results.push(buildInsight({
      id, typeId: "evidence_gap_alert", headline, summary,
      evidenceDocuments: [],
      facts: [],
      missingEvidence: [{ metric: exp.documentType, reason: "No indexed document for " + (exp.ticker || "issuer") + " covering " + dateKey(exp.periodTo) }],
      staleEvidence: [], now, documents
    }));
  }
  return results;
}

function generateSourceStalenessInsights(sources, now) {
  const results = [];
  const readiness = refreshReadiness(sources, now);
  for (const source of readiness) {
    if (source.status === "fresh") continue;
    const values = {
      sourceName: source.sourceName,
      sourceKey: source.sourceKey,
      ageDays: source.ageDays === null ? "unknown" : source.ageDays,
      thresholdDays: source.thresholdDays,
      newestPublishedAt: source.newestPublishedAt || "unavailable",
      sourceUrl: source.refreshUrl || null
    };
    const headline = headlineFor("source_staleness", values);
    const summary = summaryFor("source_staleness", values);

    const missingEvidence = [];
    const staleEvidence = [];
    if (source.newestPublishedAt === null) missingEvidence.push({ metric: "source_freshness", reason: "No documents indexed for this source." });
    else staleEvidence.push({ sourceKey: source.sourceKey, reason: "Newest document is past the " + source.thresholdDays + "-day freshness threshold." });

    const id = stableId("staleness", [source.sourceKey]);
    results.push(buildInsight({
      id, typeId: "source_staleness", headline, summary,
      evidenceDocuments: [],
      facts: [],
      missingEvidence, staleEvidence, now, documents: []
    }));
  }
  return results;
}

function generateMacroAnomalyInsights(documents, now) {
  const results = [];
  const fxDocs = documents.filter((d) =>
    (d.facts || []).some((f) => String(f.metric || "").toLowerCase() === "fx_rate_usd_kes")
  );
  if (fxDocs.length < 2) return results;

  const sorted = sortDocumentsByPeriod(fxDocs);
  const base = sorted[0];
  const compare = sorted[1];

  const baseFact = (base.facts || []).find((f) => String(f.metric || "").toLowerCase() === "fx_rate_usd_kes");
  const compareFact = (compare.facts || []).find((f) => String(f.metric || "").toLowerCase() === "fx_rate_usd_kes");
  if (!baseFact || !compareFact || !isFiniteNumberCheck(baseFact.value) || !isFiniteNumberCheck(compareFact.value)) return results;

  const guard = noHallucinationGuard(
    { ...baseFact, documentId: base.id, currency: base.currency, unit: base.unit, denominator: base.denominator },
    { ...compareFact, documentId: compare.id, currency: compare.currency, unit: compare.unit, denominator: compare.denominator }
  );
  if (!guard.allowed) return results;

  const pct = changePercent(compareFact, baseFact);
  if (pct === null) return results;

  const values = {
    indicator: "KES/USD FX rate",
    movePct: Math.abs(pct),
    baseValue: compareFact.value,
    compareValue: baseFact.value,
    unit: baseFact.unit || base.unit,
    denominator: baseFact.denominator || base.denominator,
    baseDate: dateKey(compare.periodFrom) || "previous period",
    compareDate: dateKey(base.periodFrom) || "latest period",
    sourceTitle: base.title || "CBK forex rates",
    publishedAt: dateKey(base.publishedAt),
    sourceUrl: base.sourceUrl || null
  };
  const headline = headlineFor("macro_anomaly", values);
  const summary = summaryFor("macro_anomaly", values);

  const missingEvidence = [];
  const staleEvidence = [];
  if (isSample(baseFact) || isSample(compareFact)) missingEvidence.push({ metric: "fx_rate_usd_kes", reason: "One or both FX observations are labelled sample or estimated." });
  if (base.status === "stale") staleEvidence.push({ documentId: base.id, reason: "Macro source document is past its freshness threshold." });

  const id = stableId("macro-anomaly", ["fx_rate_usd_kes", dateKey(base.periodTo), dateKey(compare.periodTo)]);
  results.push(buildInsight({
    id, typeId: "macro_anomaly", headline, summary,
    evidenceDocuments: [base, compare], facts: [baseFact, compareFact],
    missingEvidence, staleEvidence, now, documents
  }));
  return results;
}

// --- Orchestrator -----------------------------------------------------------

function sourceStats(documents, sources) {
  // Enrich caller-supplied sources with document counts and newest published
  // dates computed from the indexed documents. Private portfolio data is never
  // part of this computation.
  const bySource = new Map();
  for (const document of documents) {
    const key = document.sourceKey || "default";
    const stat = bySource.get(key) || { documentCount: 0, newestPublishedAt: null };
    stat.documentCount += 1;
    const ms = document.publishedAt ? Date.parse(document.publishedAt) : null;
    if (Number.isFinite(ms)) {
      const iso = new Date(ms).toISOString().slice(0, 10);
      if (stat.newestPublishedAt === null || iso > stat.newestPublishedAt) {
        stat.newestPublishedAt = iso;
      }
    }
    bySource.set(key, stat);
  }
  return sources.map((source) => {
    const key = source.sourceKey || source.key || "default";
    const stat = bySource.get(key) || { documentCount: 0, newestPublishedAt: null };
    return {
      sourceKey: key,
      sourceName: source.name || source.sourceKey || key,
      status: source.status || "unknown",
      authority: source.authority || "unverified",
      licenseStatus: source.licenseStatus || "verify-before-production",
      newestPublishedAt: stat.newestPublishedAt,
      documentCount: stat.documentCount,
      sourceUrl: source.sourceUrl || null,
      thresholdDays: source.thresholdDays !== undefined ? source.thresholdDays : undefined
    };
  });
}

function generateIntelligence(input) {
  const {
    documents = [],
    searchResults = [],
    briefing = null,
    portfolioHoldings = null,
    priorValuation = null,
    expectedDocuments = null,
    sources = [],
    now = Date.now()
  } = input || {};

  const nowMs = typeof now === "number" ? now : Date.now();
  const enrichedSources = sourceStats(documents, sources);
  const allCandidates = [];

  allCandidates.push(...generateIssuerComparisonInsights(documents, nowMs));
  allCandidates.push(...generateCbkRateWatchInsights(documents, nowMs));
  allCandidates.push(...generateDividendNoticeInsights(documents, nowMs, portfolioHoldings));
  allCandidates.push(...generatePortfolioDriftInsight(portfolioHoldings, priorValuation, nowMs));
  allCandidates.push(...generateEvidenceGapAlerts(documents, expectedDocuments, nowMs));
  allCandidates.push(...generateSourceStalenessInsights(enrichedSources, nowMs));
  allCandidates.push(...generateMacroAnomalyInsights(documents, nowMs));

  // Flatten built insights, carrying skipped candidates as unavailable insights
  // so the UI can show explicit gaps rather than silent omissions.
  const insights = [];
  const contradictions = [];
  const missingDataGaps = [];

  for (const candidate of allCandidates) {
    if (candidate.skipped) {
      insights.push({
        id: candidate.id || stableId("gap", [candidate.typeId, candidate.ticker || "", candidate.reason || ""]),
        type: candidate.typeId,
        typeName: (getInsightType(candidate.typeId) || {}).name || candidate.typeId,
        headline: null,
        summary: "Evidence unavailable: " + (candidate.reason || "No indexed evidence meets this insight's requirements."),
        evidenceChain: candidate.evidenceDocuments ? candidate.evidenceDocuments.map(evidenceEntry) : [],
        confidence: "unavailable",
        confidenceReasons: [candidate.reason || "Insufficient evidence."],
        freshness: "unknown",
        sourceUrl: candidate.evidenceDocuments && candidate.evidenceDocuments[0] ? candidate.evidenceDocuments[0].sourceUrl || null : null,
        publishedAt: candidate.evidenceDocuments && candidate.evidenceDocuments[0] ? dateKey(candidate.evidenceDocuments[0].publishedAt) : null,
        missingEvidence: candidate.missingEvidence || [],
        staleEvidence: candidate.staleEvidence || [],
        generatedAt: new Date(nowMs).toISOString(),
        status: "unavailable",
        skipped: true,
        skipReason: candidate.reason
      });
      if (candidate.missingEvidence) {
        for (const gap of candidate.missingEvidence) {
          missingDataGaps.push({ metric: gap.metric, reason: gap.reason, type: candidate.typeId });
        }
      }
      continue;
    }
    insights.push(candidate.insight);
  }

  // Collect facts for contradiction detection across all financial documents.
  const allFacts = [];
  for (const document of documents) {
    for (const fact of document.facts || []) {
      allFacts.push({ ...fact, documentId: document.id, sourceUrl: document.sourceUrl });
    }
  }
    const foundContradictions = detectContradictions(allFacts);
  contradictions.push(...foundContradictions);

  // Attach contradiction flags to affected insights.
  for (const insight of insights) {
    if (insight.skipped) continue;
    const relevant = foundContradictions.filter((c) =>
      insight.evidenceChain.some((e) => c.documents.some((d) => d.documentId === e.documentId))
    );
    if (relevant.length > 0) {
      insight.contradictions = relevant.map((c) => ({
        metric: c.metric,
        period: c.periodFrom + " to " + c.periodTo,
        documentCount: c.documents.length
      }));
    }
  }

  // Propagate live/fresh/stale freshness.
  const liveInsights = propagateLiveStatus(insights, nowMs);

  // Build the AccuracyReport.
  const allMetrics = ["revenue", "dividend_per_share", "central_bank_rate", "fx_rate_usd_kes"];
  const coverage = evidenceCoverage(allFacts, allMetrics);
  const sourceHealth = [];
  for (const source of enrichedSources) {
    sourceHealth.push({
      sourceKey: source.sourceKey,
      sourceName: source.sourceName,
      status: source.status,
      authority: source.authority,
      licenseStatus: source.licenseStatus,
      newestPublishedAt: source.newestPublishedAt || null,
      documentCount: source.documentCount || 0
    });
  }

  const accuracyReport = {
    evidenceCoverage: coverage.coverage === null ? 0 : coverage.coverage,
    evidenceCoveragePercent: coverage.coverage === null ? null : Math.round(coverage.coverage * 10000) / 100,
    presentMetrics: coverage.present,
    missingMetrics: coverage.missing,
    missingDataGaps,
    stalenessHeatmap: refreshReadiness(enrichedSources, nowMs),
    sourceHealth,
    contradictionCount: contradictions.length,
    generatedAt: new Date(nowMs).toISOString()
  };

  return {
    insights: liveInsights,
    accuracyReport,
    contradictions,
    missingDataGaps,
    generatedAt: new Date(nowMs).toISOString(),
    documentCount: documents.length,
    sourceCount: sources.length
  };
}

// Expose helpers for testing and for Agent 2 / Agent 6 consumers.
module.exports = {
  generateIntelligence,
  buildInsight,
  generateIssuerComparisonInsights,
  generateCbkRateWatchInsights,
  generateDividendNoticeInsights,
  generatePortfolioDriftInsight,
  generateEvidenceGapAlerts,
  generateSourceStalenessInsights,
  generateMacroAnomalyInsights,
  evidenceEntry,
  detectContradictions,
  noHallucinationGuard,
  propagateLiveStatus,
  refreshReadiness,
  incrementalDiff,
  stableId
};
