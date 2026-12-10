/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/accuracy-engine.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

// Accuracy engine: cross-reference validation, period/unit/denominator
// matching, confidence scoring and contradiction detection for Central
// Intelligence insights.
//
// Every financial value an insight cites is validated against its evidence:
// matching period, unit, currency and denominator are required before a value
// is treated as reported. When they do not match, the engine refuses to
// compute a change and reports missingEvidence instead. No value is ever
// invented.

const { confidenceLevels, stalenessThresholdDays } = require("./insight-catalog.js");

const evidenceStates = Object.freeze(["reported", "estimated", "sample", "missing", "unavailable", "stale"]);

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidDate(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && !Number.isNaN(ms);
}

function normalizeUnit(value) {
  return String(value || "").trim().toLowerCase();
}

function periodMatches(a, b) {
  return (
    isValidDate(a.periodFrom) &&
    isValidDate(a.periodTo) &&
    isValidDate(b.periodFrom) &&
    isValidDate(b.periodTo) &&
    a.periodFrom === b.periodFrom &&
    a.periodTo === b.periodTo
  );
}

function denominatorMatches(a, b) {
  return normalizeUnit(a.denominator) === normalizeUnit(b.denominator);
}

function unitMatches(a, b) {
  return normalizeUnit(a.unit) === normalizeUnit(b.unit);
}

function currencyMatches(a, b) {
  return String(a.currency || "").trim().toUpperCase() === String(b.currency || "").trim().toUpperCase();
}

// validateComparison checks two facts for matching period, unit, denominator
// and currency before they may be compared. Returns { ok, reasons[] }.
// When ok is false, no derived value (change, percentage) may be computed.
function validateComparison(base, compare) {
  const reasons = [];
  if (!base || !compare) {
    reasons.push("Both facts must be present to compare.");
    return { ok: false, reasons };
  }
  if (!isFiniteNumber(base.value) || !isFiniteNumber(compare.value)) {
    reasons.push("Both facts must carry a finite numeric value.");
    return { ok: false, reasons };
  }
  if (!periodMatches(base, compare)) {
    reasons.push(
      "Periods differ: " + (base.periodFrom || "-") + " to " + (base.periodTo || "-") +
      " vs " + (compare.periodFrom || "-") + " to " + (compare.periodTo || "-") + "."
    );
  }
  if (!unitMatches(base, compare)) {
    reasons.push("Units differ (" + base.unit + " vs " + compare.unit + ").");
  }
  if (!denominatorMatches(base, compare)) {
    reasons.push("Denominators differ (" + base.denominator + " vs " + compare.denominator + ").");
  }
  if (!currencyMatches(base, compare)) {
    reasons.push("Currencies differ (" + (base.currency || "unspecified") + " vs " + (compare.currency || "unspecified") + ").");
  }
  return { ok: reasons.length === 0, reasons };
}

function changePercent(base, compare) {
  if (!isFiniteNumber(base.value) || base.value === 0) return null;
  const absolute = compare.value - base.value;
  return Number.isFinite(absolute / Math.abs(base.value) * 100)
    ? Math.round(((absolute / Math.abs(base.value)) * 100 + Number.EPSILON) * 100) / 100
    : null;
}

function changeAbsolute(base, compare) {
  if (!isFiniteNumber(base.value) || !isFiniteNumber(compare.value)) return null;
  return Math.round((compare.value - base.value + Number.EPSILON) * 100) / 100;
}

function directionOf(changePct) {
  if (changePct === null) return "changed";
  if (changePct > 0) return "increased";
  if (changePct < 0) return "decreased";
  return "unchanged";
}

// Evidence coverage: share of expected metrics present with usable evidence.
function evidenceCoverage(facts, expectedMetrics) {
  if (!Array.isArray(expectedMetrics) || expectedMetrics.length === 0) {
    return { coverage: null, present: [], missing: [] };
  }
  const present = [];
  const missing = [];
  for (const metric of expectedMetrics) {
    const fact = facts.find((f) => String(f.metric || "").toLowerCase() === String(metric).toLowerCase());
    if (fact && isFiniteNumber(fact.value) && fact.status !== "unavailable" && fact.status !== "missing") {
      present.push(metric);
    } else {
      missing.push(metric);
    }
  }
  return { coverage: expectedMetrics.length ? present.length / expectedMetrics.length : null, present, missing };
}

// Confidence scoring. Returns { level, reasons[] }. level is one of the
// confidenceLevels. evidenceState weights reported > estimated > sample.
function evidenceStateWeight(state) {
  const weights = { reported: 4, estimated: 3, sample: 2, stale: 1, missing: 0, unavailable: 0 };
  return weights[String(state || "").toLowerCase()] || 0;
}

function scoreConfidence(inputs) {
  const reasons = [];
  const {
    evidenceCount = 0,
    evidenceMinimum = 0,
    allAligned = false,
    states = [],
    periodAligned = true,
    unitAligned = true,
    denominatorAligned = true,
    authority = "unverified",
    sampleLabelled = false
  } = inputs || {};

  let score = 0;

  if (!periodAligned || !unitAligned || !denominatorAligned) {
    reasons.push("Period, unit or denominator mismatch; confidence capped at unavailable.");
    return { level: "unavailable", reasons: ["No comparable evidence: period, unit or denominator mismatch."] };
  }

  if (evidenceCount < evidenceMinimum) {
    reasons.push(
      "Only " + evidenceCount + " of " + evidenceMinimum + " required evidence documents present."
    );
    return { level: "unavailable", reasons };
  }

  const worstState = states.reduce((min, s) => Math.min(min, evidenceStateWeight(s)), 4);
  const bestState = states.reduce((max, s) => Math.max(max, evidenceStateWeight(s)), 0);

  score += bestState;
  score -= 4 - worstState;
  if (evidenceCount > 1) score += 1;
  if (allAligned) score += 1;
  if (authority === "official-primary") score += 1;
  if (sampleLabelled) score -= 1;

  if (score >= 7) {
    return { level: "high", reasons: ["Multiple aligned, reported evidence from an authoritative source."] };
  }
  if (score >= 5) {
    return { level: "medium", reasons: ["Aligned evidence, at least one reported source; some estimation or sampling present."] };
  }
  if (score >= 3) {
    return { level: "low", reasons: ["Limited or partly estimated evidence; treat as indicative."] };
  }
  return { level: "unavailable", reasons: ["Insufficient evidence to assign confidence."] };
}

// detectContradictions finds facts that share the same metric, period, unit,
// denominator and currency but report different values. These are conflicting
// documents that must be flagged, not silently reconciled.
function detectContradictions(facts) {
  const contradictions = [];
  const byKey = new Map();
  for (const fact of facts) {
    if (!isFiniteNumber(fact.value)) continue;
    const key =
      String(fact.metric || "").toLowerCase() + "|" +
      String(fact.periodFrom || "") + "|" +
      String(fact.periodTo || "") + "|" +
      normalizeUnit(fact.unit) + "|" +
      normalizeUnit(fact.denominator) + "|" +
      String(fact.currency || "").toUpperCase();
    const bucket = byKey.get(key) || [];
    bucket.push(fact);
    byKey.set(key, bucket);
  }
  for (const [key, bucket] of byKey) {
    if (bucket.length < 2) continue;
    const values = bucket.map((f) => f.value);
    const distinct = new Set(values);
    if (distinct.size < 2) continue;
    contradictions.push({
      key,
      metric: bucket[0].metric,
      periodFrom: bucket[0].periodFrom,
      periodTo: bucket[0].periodTo,
      unit: bucket[0].unit,
      denominator: bucket[0].denominator,
      currency: bucket[0].currency,
      documents: bucket.map((f) => ({
        documentId: f.documentId || null,
        value: f.value,
        status: f.status,
        citation: f.citation || "",
        sourceUrl: f.sourceUrl || ""
      })),
      resolved: null
    });
  }
  return contradictions;
}

// noHallucinationGuard refuses to treat a value as reported unless its evidence
// passes period/unit/denominator alignment against a reference fact. Returns
// { allowed, value, reason }. When not allowed, callers must report the value
// as unavailable rather than inventing it.
function noHallucinationGuard(candidate, reference) {
  if (!candidate || !isFiniteNumber(candidate.value)) {
    return { allowed: false, value: null, reason: "Candidate value is missing or non-numeric." };
  }
  if (!reference || !isFiniteNumber(reference.value)) {
    return { allowed: false, value: null, reason: "No reference evidence available for validation." };
  }
  const validation = validateComparison(reference, candidate);
  if (!validation.ok) {
    return {
      allowed: false,
      value: null,
      reason: "Value refused: " + validation.reasons.join(" ")
    };
  }
  return { allowed: true, value: candidate.value, reason: "Evidence aligned: period, unit, denominator and currency match." };
}

// freshnessFor computes the staleness state of a document against a reference
// now timestamp (epoch ms). Returns { state, ageDays, thresholdDays, publishedAt }.
function freshnessFor(document, now) {
  const publishedAt = document && document.publishedAt ? String(document.publishedAt) : "";
  const ms = isValidDate(publishedAt) ? Date.parse(publishedAt) : null;
  const thresholdDays = document && document.sourceKey
    ? stalenessThresholdDays[document.sourceKey] || stalenessThresholdDays.default
    : stalenessThresholdDays.default;
  let ageDays = null;
  let state = "unknown";
  if (ms === null) {
    state = "unknown";
  } else {
    ageDays = Math.max(0, (now - ms) / (1000 * 60 * 60 * 24));
    if (ageDays <= thresholdDays) {
      state = ageDays < thresholdDays / 2 ? "live" : "fresh";
    } else {
      state = "stale";
    }
  }
  return { state, ageDays, thresholdDays, publishedAt };
}

module.exports = {
  evidenceStates,
  isFiniteNumber,
  isValidDate,
  normalizeUnit,
  periodMatches,
  unitMatches,
  denominatorMatches,
  currencyMatches,
  validateComparison,
  changePercent,
  changeAbsolute,
  directionOf,
  evidenceCoverage,
  evidenceStateWeight,
  scoreConfidence,
  detectContradictions,
  noHallucinationGuard,
  freshnessFor
};
