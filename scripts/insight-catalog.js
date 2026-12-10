/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/insight-catalog.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

// Insight catalog: type definitions and evidence-bound templates for the
// Central Intelligence growth engine.
//
// Every insight type declares the document and evidence fields it requires, the
// headline/summary templates it renders, and the confidence rules it applies.
// Values are never invented: when required evidence is missing the generator
// reports missingEvidence instead of fabricating a figure.
//
// This module is additive and intentionally stateless: it describes *what* an
// insight type is, while scripts/intelligence-growth.js decides *when* to emit
// one and scripts/accuracy-engine.js scores it.

const confidenceLevels = Object.freeze(["high", "medium", "low", "unavailable"]);
const freshnessStates = Object.freeze(["live", "fresh", "stale", "unknown"]);

// Staleness thresholds (days since publishedAt) by source key. Official NSE and
// CBK sources carry shorter windows because they are time-sensitive market
// context. Unknown sources fall back to default.
const stalenessThresholdDays = Object.freeze({
  nse_issuer_announcements: 30,
  cbk_weekly_bulletin: 14,
  cbk_monetary_policy: 7,
  cma_statistical_bulletin: 30,
  knbs: 90,
  national_treasury: 30,
  default: 30
});

function thresholdFor(sourceKey) {
  return Object.prototype.hasOwnProperty.call(stalenessThresholdDays, sourceKey)
    ? stalenessThresholdDays[sourceKey]
    : stalenessThresholdDays.default;
}

// Forbidden advice/urgency vocabulary. Insight output must never contain these
// words, so the generator can reject any candidate headline that does.
const adviceVocabulary = Object.freeze([
  "buy", "sell", "hold", "purchase", "acquire", "dump", "short", "long",
  "should", "must", "ought", "urgent", "immediately", "act now", "buy the dip",
  "take profit", "stop loss", "enter", "exit", "position", "trade",
  "bullish", "bearish", "outperform", "underperform", "overweight", "underweight"
]);

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function advicePattern(word) {
  const escaped = escapeRegExp(word);
  return word === "urgent"
    ? new RegExp("\\burgent(?:ly)?\\b")
    : new RegExp("\\b" + escaped + "\\b");
}

function containsAdvice(text) {
  const lowered = String(text || "").toLowerCase();
  return adviceVocabulary.some((word) => advicePattern(word).test(lowered));
}

// Each insight type spec. `templateValues` documents the placeholder names the
// generator must supply. `evidenceMinimum` is the count of distinct documents
// required before the insight can be emitted at all.
const insightTypes = Object.freeze({
  issuer_result_comparison: {
    id: "issuer_result_comparison",
    name: "Issuer result comparison",
    category: "issuer",
    description:
      "Compares a reported issuer financial metric across two aligned filing periods " +
      "from NSE announcements, with matching period, unit, currency and denominator.",
    requiredDocumentTypes: ["annual_result", "interim_result", "financial_statement"],
    requiredFactMetrics: ["revenue"],
    evidenceMinimum: 2,
    freshnessThresholdDays: 30,
    headlineTemplate:
      "{ticker} {metric} {direction} {changePct}% from {basePeriod} to {comparePeriod} " +
      "({unit}, {denominator}, {currency}).",
    summaryTemplate:
      "{ticker} reported {metric} of {baseValue} {unit} for {basePeriod} and {compareValue} " +
      "{unit} for {comparePeriod}. The {direction} of {changePct}% is computed from the two " +
      "aligned filings. Source: {sourceTitle}, published {publishedAt}.",
    confidenceRules: {
      high: "Two aligned documents, matching unit/denominator/period, both reported (not estimated).",
      medium: "Two aligned documents, matching unit/denominator/period, one or both estimated or sample.",
      low: "Documents aligned but evidence state is missing or status is unavailable.",
      unavailable: "Fewer than two comparable documents or period/unit/denominator mismatch."
    }
  },
  cbk_rate_watch: {
    id: "cbk_rate_watch",
    name: "CBK rate watch",
    category: "macro",
    description:
      "Tracks the Central Bank of Kenya Central Bank Rate from CBK weekly bulletins and " +
      "monetary policy communications. Percent per annum, context only, not a rate signal.",
    requiredDocumentTypes: ["macro_bulletin", "monetary_policy_statement", "rate_notice"],
    requiredFactMetrics: ["central_bank_rate"],
    evidenceMinimum: 1,
    freshnessThresholdDays: 14,
    headlineTemplate:
      "CBK Central Bank Rate {verb} {value} {unit} ({denominator}). Source: {sourceTitle}, " +
      "published {publishedAt}.",
    summaryTemplate:
      "The Central Bank of Kenya {verb} the Central Bank Rate at {value} {unit} ({denominator}) " +
      "for the period {periodFrom} to {periodTo}. This is macro context only and is not a " +
      "rate recommendation. Source: {sourceTitle}, {sourceUrl}.",
    confidenceRules: {
      high: "CBK official bulletin, reported rate, matching unit and denominator.",
      medium: "CBK-related source or sample-labelled rate.",
      low: "Rate present but evidence state unclear or source authority unverified.",
      unavailable: "No central_bank_rate fact found in any indexed CBK document."
    }
  },
  dividend_notice: {
    id: "dividend_notice",
    name: "Dividend notice",
    category: "issuer",
    description:
      "Flags a declared dividend per share with an ex-date and the count of portfolio " +
      "holdings affected. KES per share, labelled as sample when derived from fixtures.",
    requiredDocumentTypes: ["annual_result", "interim_result", "dividend_notice"],
    requiredFactMetrics: ["dividend_per_share"],
    evidenceMinimum: 1,
    freshnessThresholdDays: 90,
    headlineTemplate:
      "Dividend declared for {ticker}: {value} {unit}. Ex-date: {exDate}. {holdingCount} " +
      "portfolio {holdingLabel} affected.",
    summaryTemplate:
      "{issuer} declared a dividend of {value} {unit} with ex-date {exDate} for the period " +
      "{periodFrom} to {periodTo}. {holdingCount} portfolio {holdingLabel} reference this " +
      "issuer. This is a dated corporate-action observation only. Source: {sourceTitle}, " +
      "published {publishedAt}.",
    confidenceRules: {
      high: "Dividend fact from an issuer announcement, reported (not estimated).",
      medium: "Dividend fact present but labelled sample or estimated.",
      low: "Dividend fact present with unclear status or missing ex-date.",
      unavailable: "No dividend_per_share fact found for the issuer."
    }
  },
  portfolio_drift: {
    id: "portfolio_drift",
    name: "Portfolio drift",
    category: "portfolio",
    description:
      "Compares a holding's weight between two valuations using on-device portfolio " +
      "evidence only. Shows price and share-count changes; never trade advice.",
    requiredDocumentTypes: [],
    requiredFactMetrics: [],
    evidenceMinimum: 0,
    freshnessThresholdDays: 1,
    headlineTemplate:
      "Your {ticker} holding weight {driftVerb} from {baseWeightPct}% to {currentWeightPct}% " +
      "since {baseDate}.",
    summaryTemplate:
      "The {ticker} holding moved from {baseWeightPct}% of portfolio equity on {baseDate} to " +
      "{currentWeightPct}% on {currentDate}, a {driftDirection} of {driftPct} percentage points. " +
      "Underlying drivers: share count {shareChange} and price {priceChange}. This evidence is " +
      "computed on device from local portfolio data; no recommendation follows from it. " +
      "Source: on-device portfolio valuation, {currentDate}.",
    confidenceRules: {
      high: "Two on-device valuations with matching currency and share counts.",
      medium: "One valuation plus cached prior state.",
      low: "Valuation present but share count or price unavailable.",
      unavailable: "No portfolio valuation evidence available on device."
    }
  },
  evidence_gap_alert: {
    id: "evidence_gap_alert",
    name: "Evidence gap alert",
    category: "coverage",
    description:
      "Reports an expected issuer or regulator document that has not been indexed for a " +
      "requested period, so comparisons depending on it are unavailable.",
    requiredDocumentTypes: [],
    requiredFactMetrics: [],
    evidenceMinimum: 0,
    freshnessThresholdDays: 7,
    headlineTemplate:
      "No {documentType} found for {tickerOrIssuer} for period ending {periodEnd}.",
    summaryTemplate:
      "The requested {documentType} for {tickerOrIssuer} covering {periodFrom} to {periodTo} " +
      "is not present in the indexed document desk. Any comparison or metric depending on this " +
      "period is unavailable until the document is indexed. Source: document desk index, " +
      "checked {checkedAt}.",
    confidenceRules: {
      high: "Absence confirmed across all indexed sources for the requested period.",
      medium: "Absence confirmed for the primary source; secondary sources not yet checked.",
      low: "Search incomplete or source coverage unknown.",
      unavailable: "Cannot confirm absence because the document index is unavailable."
    }
  },
  source_staleness: {
    id: "source_staleness",
    name: "Source staleness",
    category: "coverage",
    description:
      "Flags an indexed source whose newest document is older than its staleness threshold " +
      "and recommends a refresh. Stale evidence is never presented as current.",
    requiredDocumentTypes: [],
    requiredFactMetrics: [],
    evidenceMinimum: 0,
    freshnessThresholdDays: 1,
    headlineTemplate:
      "{sourceName} data is {ageDays} days old and is marked stale. Refresh recommended.",
    summaryTemplate:
      "The newest indexed document from {sourceName} ({sourceKey}) was published on {newestPublishedAt}, " +
      "which is {ageDays} days ago against a {thresholdDays}-day staleness threshold for this source. " +
      "Insights derived from this source carry staleEvidence until a successful refresh. " +
      "Source: {sourceUrl}.",
    confidenceRules: {
      high: "Newest document date is known and exceeds the source's staleness threshold.",
      medium: "Newest document date is approximate but clearly beyond threshold.",
      low: "Newest document date unavailable; staleness inferred from source status.",
      unavailable: "No documents indexed for the source; freshness cannot be assessed."
    }
  },
  macro_anomaly: {
    id: "macro_anomaly",
    name: "Macro anomaly",
    category: "macro",
    description:
      "Flags a week-over-week movement in a Kenya macro indicator (for example KES/USD FX " +
      "or CBK rate) from official publications. Context only, not a trade signal.",
    requiredDocumentTypes: ["macro_bulletin", "fx_rate", "economic_indicator"],
    requiredFactMetrics: ["fx_rate_usd_kes", "central_bank_rate", "inflation_rate"],
    evidenceMinimum: 2,
    freshnessThresholdDays: 7,
    headlineTemplate:
      "{indicator} moved {movePct}% week-over-week from {baseValue} to {compareValue} " +
      "{unit} ({denominator}).",
    summaryTemplate:
      "{indicator} changed from {baseValue} {unit} on {baseDate} to {compareValue} {unit} on " +
      "{compareDate}, a {movePct}% week-over-week move. Source: {sourceTitle}, {publishedAt}. " +
      "This is macro context only and is not a currency recommendation.",
    confidenceRules: {
      high: "Two dated official observations, matching unit and denominator.",
      medium: "Two observations but one estimated or sample-labelled.",
      low: "Observations present with mismatched units or unclear dates.",
      unavailable: "Fewer than two dated macro observations for the indicator."
    }
  }
});

function listInsightTypes() {
  return Object.values(insightTypes);
}

function getInsightType(id) {
  return insightTypes[id] || null;
}

function requiredEvidenceFor(typeId) {
  const type = getInsightType(typeId);
  if (!type) return null;
  return {
    requiredDocumentTypes: type.requiredDocumentTypes,
    requiredFactMetrics: type.requiredFactMetrics,
    evidenceMinimum: type.evidenceMinimum,
    freshnessThresholdDays: type.freshnessThresholdDays
  };
}

function render(template, values) {
  return String(template).replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(values, key)
      ? String(values[key] === null || values[key] === undefined ? "" : values[key])
      : match;
  });
}

function headlineFor(typeId, values) {
  const type = getInsightType(typeId);
  if (!type) return null;
  return render(type.headlineTemplate, values);
}

function summaryFor(typeId, values) {
  const type = getInsightType(typeId);
  if (!type) return null;
  return render(type.summaryTemplate, values);
}

function adviceVerbsIn(text) {
  const lowered = String(text || "").toLowerCase();
  return adviceVocabulary.filter((word) => advicePattern(word).test(lowered));
}

module.exports = {
  confidenceLevels,
  freshnessStates,
  stalenessThresholdDays,
  thresholdFor,
  insightTypes,
  listInsightTypes,
  getInsightType,
  requiredEvidenceFor,
  headlineFor,
  summaryFor,
  containsAdvice,
  adviceVerbsIn,
  render
};
