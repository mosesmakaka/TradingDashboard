/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/briefing-engine.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

/*
 * Evidence-bound briefing and analysis engine.
 *
 * The engine only restates saved evidence fields. It refuses comparisons when
 * periods, units, currencies or denominators are not aligned. Private portfolio
 * evidence is never sent to a hosted provider; it is either handled by the
 * injected on-device bridge or returned as on-device-required.
 */

const {
  createAIAdapter,
  ON_DEVICE_MODEL,
  DETERMINISTIC_MODEL,
  assertNoAdvice,
  findAdvice,
  validateCitedText,
  citationMarkers,
  isPrivateEvidence,
  isHttpsUrl,
  sha256,
  stableStringify,
  numberOrNull,
  redactPII
} = require("./ai-adapter.js");

const ANALYSES_PREFIX = "/api/v1/analyses";
const BRIEFING_SCOPES = Object.freeze(["today", "portfolio", "watchlist", "research"]);
const ANALYSIS_KINDS = Object.freeze(["compare", "explain"]);
const ALLOWED_STATUSES = new Set(["sample", "missing", "estimated", "stale", "curated"]);
const MAX_REQUESTED_EVIDENCE = 50;
const MAX_SUMMARY_ITEMS = 8;
const DISCLAIMER = "Read-only evidence summary. No trade recommendation, price target or prediction is made.";

const FRESHNESS_DAYS = Object.freeze({
  market: 30,
  market_quote: 30,
  quote: 30,
  price: 30,
  news: 14,
  macro: 45,
  macro_bulletin: 45,
  regulatory: 45,
  annual_result: 90,
  annual_report: 90,
  interim_result: 90,
  report: 90,
  default: 90
});

const AUTHORITY_SCORES = Object.freeze({
  "official-primary": 1,
  "official-context": 0.9,
  curated: 0.8,
  publisher: 0.65,
  sample: 0.5,
  unverified: 0.4,
  unknown: 0.4
});

const STATUS_QUALITY = Object.freeze({
  curated: 1,
  sample: 0.7,
  estimated: 0.3,
  stale: 0.2,
  missing: 0
});

const PROMPT_DEFINITIONS = [
  {
    id: "public.briefing",
    version: 1,
    scope: "public",
    description: "Evidence-bound public briefing summary.",
    template: [
      "You summarize saved public evidence for a Kenyan NSE research desk.",
      "Use only the supplied evidence fields: evidenceId, title, issuer, ticker, publishedAt, periodFrom, periodTo, currency, unit, denominator, value, status and citation.",
      "Never invent a number, date, period, currency, unit, denominator, cause or outcome.",
      "Do not give trade advice, recommendations, price targets, predictions, urgency or celebrations.",
      "State missing or stale evidence explicitly.",
      "Every sentence must cite at least one supplied evidence ID as [E:<evidenceId>].",
      "Return only JSON: {\"summary\":\"...\",\"citedEvidenceIds\":[\"...\"]}."
    ].join(" ")
  },
  {
    id: "public.comparison",
    version: 1,
    scope: "public",
    description: "Evidence-bound public comparison summary.",
    template: [
      "You compare saved public evidence for a Kenyan NSE research desk.",
      "Compare only evidence with the same metric, aligned period length, matching unit, matching currency or a labeled FX conversion, and a known matching denominator.",
      "Refuse the comparison when any of those conditions fails; do not estimate or interpolate a missing value.",
      "Never invent a number, date, period, currency, unit, denominator, cause or outcome.",
      "Do not give trade advice, recommendations, price targets, predictions, urgency or celebrations.",
      "Every sentence must cite at least one supplied evidence ID as [E:<evidenceId>].",
      "Return only JSON: {\"summary\":\"...\",\"citedEvidenceIds\":[\"...\"]}."
    ].join(" ")
  },
  {
    id: "public.analysis",
    version: 1,
    scope: "public",
    description: "Evidence-bound public explain or compare response.",
    template: [
      "You explain saved public evidence for a Kenyan NSE research desk.",
      "Answer only from the supplied evidence. Use the evidence periods, units, currencies, denominators, status and citations exactly as recorded.",
      "Never invent a number, date, period, currency, unit, denominator, cause or outcome.",
      "Do not give trade advice, recommendations, price targets, predictions, urgency or celebrations.",
      "State missing or stale evidence explicitly.",
      "Every sentence must cite at least one supplied evidence ID as [E:<evidenceId>].",
      "Return only JSON: {\"summary\":\"...\",\"citedEvidenceIds\":[\"...\"]}."
    ].join(" ")
  },
  {
    id: "private.portfolio",
    version: 1,
    scope: "private",
    description: "On-device private portfolio reasoning prompt.",
    template: [
      "You answer a private portfolio question using only the on-device evidence snapshot.",
      "This prompt and its evidence must never be sent to a hosted service.",
      "Never invent a number, date, holding, transaction or outcome.",
      "Do not give trade advice, recommendations, price targets, predictions, urgency or celebrations.",
      "State missing or stale evidence explicitly.",
      "Every sentence must cite at least one supplied evidence ID as [E:<evidenceId>].",
      "Return JSON: {\"summary\":\"...\",\"citedEvidenceIds\":[\"...\"]}."
    ].join(" ")
  }
];

const PROMPT_HASH_LOCK = Object.freeze({
  "public.briefing@1": "fe84168383e1c70be2ba5f3b5bc2aba8956983e7efde20e146a221ae6ff80726",
  "public.comparison@1": "db97054ce63157f98c4b13f0882d90810f3fe3cdc5577ba57a405b99e35ba993",
  "public.analysis@1": "ddba8bc097167c0d50e7c65c33d0d6e069f75fc4bff91d1921024918faaf1e0d",
  "private.portfolio@1": "fe8881e14aa08dc8396d03706a88e6bc119cc6ecbcdc78dc8ca92e4df1a4c15b"
});

function buildPromptRegistry() {
  const registry = new Map();
  for (const definition of PROMPT_DEFINITIONS) {
    const hash = sha256(definition.template);
    const prompt = Object.freeze({
      ...definition,
      sha256: hash,
      ref: definition.id + "@" + definition.version + "#" + hash.slice(0, 12)
    });
    registry.set(definition.id + "@" + definition.version, prompt);
    registry.set(definition.id, prompt);
  }
  return registry;
}

const PROMPT_REGISTRY = buildPromptRegistry();

function fail(message, code = "BRIEFING_ERROR", status = 422) {
  throw Object.assign(new Error(message), { code, status });
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function uniqueStrings(value, limit = MAX_REQUESTED_EVIDENCE) {
  const list = Array.isArray(value) ? value : (value ? [value] : []);
  return [...new Set(list.map((item) => String(item || "").trim()).filter(Boolean))].slice(0, limit);
}

function toDate(value) {
  if (value instanceof Date) { return Number.isFinite(value.getTime()) ? value : new Date(); }
  if (typeof value === "number" && Number.isFinite(value)) { return new Date(value); }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime())) { return parsed; }
  }
  return new Date();
}

function parseDate(value) {
  if (typeof value !== "string" || !value.trim()) { return null; }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dayCount(fromMs, toMs) {
  return Math.round((toMs - fromMs) / 86_400_000);
}

function normalizeToken(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function promptReference(reference) {
  const text = String(reference || "").trim();
  if (!text) { return null; }
  if (PROMPT_REGISTRY.has(text)) { return PROMPT_REGISTRY.get(text); }
  if (text.includes("#")) {
    const base = text.split("#")[0];
    const prompt = PROMPT_REGISTRY.get(base);
    if (!prompt) { return null; }
    if (prompt.sha256 !== text.split("#")[1] && prompt.ref !== text) {
      fail("The prompt hash does not match the registered version.", "PROMPT_HASH_MISMATCH", 500);
    }
    return prompt;
  }
  return null;
}

function getPrompt(reference) {
  const prompt = promptReference(reference);
  if (!prompt) { fail("Unknown prompt version: " + String(reference), "PROMPT_VERSION_UNKNOWN", 500); }
  assertPromptIntegrity(prompt);
  return prompt;
}

function verifyPrompt(prompt) {
  return !!prompt && sha256(prompt.template) === prompt.sha256;
}

function assertPromptIntegrity(prompt = null) {
  const list = prompt ? [prompt] : PROMPT_DEFINITIONS.map((definition) => PROMPT_REGISTRY.get(definition.id + "@" + definition.version));
  for (const entry of list) {
    if (!entry || !verifyPrompt(entry)) {
      fail("A prompt template changed without a version bump. Add a new version and update its hash.", "PROMPT_HASH_MISMATCH", 500);
    }
    const locked = PROMPT_HASH_LOCK[entry.id + "@" + entry.version];
    if (locked && locked !== "PENDING" && locked !== entry.sha256) {
      fail("The prompt hash lock does not match " + entry.id + "@" + entry.version + ".", "PROMPT_HASH_MISMATCH", 500);
    }
  }
  return true;
}

function listPrompts() {
  return PROMPT_DEFINITIONS.map((definition) => {
    const prompt = PROMPT_REGISTRY.get(definition.id + "@" + definition.version);
    return {
      id: prompt.id,
      version: prompt.version,
      scope: prompt.scope,
      description: prompt.description,
      sha256: prompt.sha256,
      ref: prompt.ref
    };
  });
}

function defaultPromptFor(scope, comparison) {
  if (scope === "portfolio") { return "private.portfolio"; }
  return comparison ? "public.comparison" : "public.briefing";
}

function normalizeEvidence(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    fail("Evidence must be an object.", "EVIDENCE_INVALID");
  }
  const evidenceId = String(raw.evidenceId || raw.id || "").trim();
  if (!evidenceId) { fail("Evidence requires an evidenceId.", "EVIDENCE_ID_REQUIRED"); }
  const statusText = String(raw.status || "missing").toLowerCase();
  const status = ALLOWED_STATUSES.has(statusText) ? statusText : "missing";
  const value = raw.value === null || raw.value === undefined || raw.value === "" ? null : Number(raw.value);
  if (value !== null && !Number.isFinite(value)) {
    fail("Evidence " + evidenceId + " has a non-finite value.", "EVIDENCE_VALUE_INVALID");
  }
  return {
    evidenceId,
    documentId: String(raw.documentId || raw.document_id || ""),
    sourceKey: String(raw.sourceKey || ""),
    metric: String(raw.metric || raw.type || "document"),
    title: String(raw.title || raw.documentTitle || ""),
    issuer: String(raw.issuer || ""),
    ticker: String(raw.ticker || "").toUpperCase(),
    sourceUrl: String(raw.sourceUrl || raw.url || ""),
    publishedAt: String(raw.publishedAt || ""),
    periodFrom: String(raw.periodFrom || ""),
    periodTo: String(raw.periodTo || ""),
    currency: String(raw.currency || ""),
    unit: String(raw.unit || ""),
    denominator: String(raw.denominator || ""),
    value,
    status,
    citation: String(raw.citation || ""),
    type: String(raw.type || raw.documentType || ""),
    authority: String(raw.authority || "unknown"),
    privacy: String(raw.privacy || ""),
    visibility: String(raw.visibility || ""),
    accountId: raw.accountId || raw.account_id || "",
    account_id: raw.account_id || "",
    portfolioId: raw.portfolioId || raw.portfolio_id || "",
    portfolio_id: raw.portfolio_id || "",
    deviceId: raw.deviceId || raw.device_id || "",
    device_id: raw.device_id || ""
  };
}

function evidenceFromDesk(data) {
  const documents = Array.isArray(data?.documents) ? data.documents : [];
  const sources = new Map((Array.isArray(data?.sources) ? data.sources : []).map((source) => [source.key, source]));
  const output = [];
  for (const document of documents) {
    if (!document || !document.id) { continue; }
    const source = sources.get(document.sourceKey);
    const base = {
      documentId: document.id,
      sourceKey: document.sourceKey || "",
      title: document.title || "",
      issuer: document.issuer || "",
      ticker: document.ticker || "",
      sourceUrl: document.sourceUrl || "",
      publishedAt: document.publishedAt || "",
      periodFrom: document.periodFrom || "",
      periodTo: document.periodTo || "",
      currency: document.currency || "",
      unit: document.unit || "",
      denominator: document.denominator || "",
      status: document.status || "missing",
      citation: document.citation || "",
      type: document.type || "report",
      authority: source?.authority || "unknown",
      privacy: document.privacy || "",
      visibility: document.visibility || "",
      accountId: document.accountId || "",
      portfolioId: document.portfolioId || "",
      deviceId: document.deviceId || ""
    };
    const facts = Array.isArray(document.facts) ? document.facts : [];
    if (facts.length) {
      for (const fact of facts) {
        output.push(normalizeEvidence({
          ...base,
          ...fact,
          evidenceId: fact.evidenceId || document.id + "::" + String(fact.metric || "value"),
          documentId: document.id,
          metric: fact.metric || "value",
          value: fact.value,
          status: fact.status || document.status,
          citation: fact.citation || document.citation,
          unit: fact.unit || document.unit,
          denominator: fact.denominator || document.denominator,
          periodFrom: fact.periodFrom || document.periodFrom,
          periodTo: fact.periodTo || document.periodTo,
          type: fact.type || document.type
        }));
      }
    } else {
      output.push(normalizeEvidence({
        ...base,
        evidenceId: document.id,
        metric: document.type || "document",
        value: null
      }));
    }
  }
  return output;
}

function freshnessThreshold(evidence) {
  const type = normalizeToken(evidence.type);
  if (FRESHNESS_DAYS[type]) { return FRESHNESS_DAYS[type]; }
  if (type.includes("market") || type.includes("quote") || type.includes("price")) { return FRESHNESS_DAYS.market; }
  if (type.includes("macro") || type.includes("regulat")) { return FRESHNESS_DAYS.macro; }
  if (type.includes("news")) { return FRESHNESS_DAYS.news; }
  if (type.includes("annual") || type.includes("interim") || type.includes("report") || type.includes("result")) {
    return FRESHNESS_DAYS.annual_result;
  }
  return FRESHNESS_DAYS.default;
}

function evaluateFreshness(evidence, now = new Date()) {
  const thresholdDays = freshnessThreshold(evidence);
  const published = parseDate(evidence.publishedAt);
  if (published === null) {
    return { stale: true, reason: "undated", ageDays: null, thresholdDays };
  }
  const ageDays = Math.floor((toDate(now).getTime() - published) / 86_400_000);
  if (ageDays < -1) {
    return { stale: true, reason: "future-dated", ageDays, thresholdDays };
  }
  if (evidence.status === "stale") {
    return { stale: true, reason: "source-status-stale", ageDays, thresholdDays };
  }
  if (ageDays > thresholdDays) {
    return { stale: true, reason: "older-than-" + thresholdDays + "-days", ageDays, thresholdDays };
  }
  return { stale: false, reason: null, ageDays, thresholdDays };
}

function classifyPrivacy(evidence) {
  if (!evidence.length) { return "public"; }
  if (evidence.some((item) => isPrivateEvidence(item))) { return "private"; }
  if (evidence.every((item) => item.status === "sample")) { return "sample"; }
  return "public";
}

function selectForScope(evidence, scope, options = {}) {
  if (scope === "watchlist") {
    const tickers = new Set((options.tickers || []).map((ticker) => String(ticker).toUpperCase()).filter(Boolean));
    if (tickers.size) {
      return evidence.filter((item) => tickers.has(item.ticker));
    }
    return evidence.filter((item) => item.ticker);
  }
  if (scope === "today") {
    const now = toDate(options.now);
    const windowDays = Number.isFinite(Number(options.todayWindowDays)) ? Number(options.todayWindowDays) : 30;
    const recent = evidence.filter((item) => {
      const published = parseDate(item.publishedAt);
      return published !== null && (now.getTime() - published) / 86_400_000 <= windowDays;
    });
    if (recent.length) { return recent; }
    return [...evidence].sort((a, b) => (parseDate(b.publishedAt) || 0) - (parseDate(a.publishedAt) || 0)).slice(0, 5);
  }
  return evidence;
}

function citationFor(evidence) {
  return {
    evidenceId: evidence.evidenceId,
    sourceUrl: evidence.sourceUrl || null,
    documentTitle: evidence.title || null,
    pageOrSection: evidence.citation || null,
    publishedAt: evidence.publishedAt || null,
    documentId: evidence.documentId || null,
    metric: evidence.metric || null,
    status: evidence.status,
    periodFrom: evidence.periodFrom || null,
    periodTo: evidence.periodTo || null,
    currency: evidence.currency || null,
    unit: evidence.unit || null,
    denominator: evidence.denominator || null
  };
}

function citationsFromText(text, evidence) {
  const byId = new Map(evidence.map((item) => [item.evidenceId, item]));
  const ids = [...new Set(citationMarkers(text))];
  const ordered = ids.length ? ids : evidence.map((item) => item.evidenceId);
  return ordered.map((id) => byId.get(id)).filter(Boolean).map(citationFor);
}

function metricLabel(metric) {
  const text = redactPII(String(metric || "recorded value").replace(/_/g, " ").replace(/\s+/g, " ").trim());
  return text || "recorded value";
}

function safeLabel(value, fallback) {
  const text = redactPII(String(value || "").trim()).slice(0, 180);
  if (!text || findAdvice(text).length) { return fallback; }
  return text;
}

function formatValue(value) {
  return Number.isFinite(value) ? String(value) : "unavailable";
}

function summarizeEvidence({ evidence, comparison = null, now = new Date() }) {
  const sentences = [];
  if (comparison?.comparable) {
    const base = comparison.base;
    const compare = comparison.compare;
    const fxNote = comparison.fx
      ? " after converting the earlier value at the labeled rate of " + formatValue(comparison.fx.rate) + " " +
        comparison.fx.from + " per " + comparison.fx.to + " as of " + comparison.fx.asOf + " from " + comparison.fx.source
      : "";
    sentences.push(
      metricLabel(comparison.metric) + " was " + formatValue(base.value) + " " + comparison.unit +
      " for " + base.periodFrom + " to " + base.periodTo + ", compared with " +
      formatValue(comparison.compare.convertedValue) + " " + comparison.unit +
      " for " + compare.periodFrom + " to " + compare.periodTo + fxNote +
      "; the recorded difference is " + formatValue(comparison.absolute) + " " + comparison.unit +
      " (" + comparison.status + "). [E:" + base.evidenceId + "] [E:" + compare.evidenceId + "]"
    );
  }

  const sorted = [...evidence].sort((a, b) => {
    const dateA = parseDate(a.publishedAt) || 0;
    const dateB = parseDate(b.publishedAt) || 0;
    if (dateA !== dateB) { return dateB - dateA; }
    return a.evidenceId.localeCompare(b.evidenceId);
  }).slice(0, MAX_SUMMARY_ITEMS);

  for (const item of sorted) {
    const fresh = evaluateFreshness(item, now);
    const issuer = safeLabel(item.issuer || item.ticker, "A saved public source");
    if (item.status === "missing") {
      sentences.push(
        metricLabel(item.metric) + " is marked missing in " + safeLabel(item.title, "a saved document") +
        "; no value is available. [E:" + item.evidenceId + "]"
      );
    } else if (item.value === null) {
      sentences.push(
        safeLabel(item.title, "A saved public document") + " was published " +
        (item.publishedAt || "without a saved publication date") +
        "; no numeric value is saved. [E:" + item.evidenceId + "]"
      );
    } else {
      const period = item.periodFrom && item.periodTo
        ? item.periodFrom + " to " + item.periodTo
        : "an unstated period";
      const unit = item.unit || "an unstated unit";
      const denominator = item.denominator ? "; " + item.denominator : "";
      sentences.push(
        issuer + " recorded " + metricLabel(item.metric) + " of " + formatValue(item.value) + " " + unit +
        " for " + period + " (" + item.status + denominator + "). [E:" + item.evidenceId + "]"
      );
    }
    if (fresh.stale) {
      sentences.push(
        "The evidence for " + metricLabel(item.metric) + " is past its " + fresh.thresholdDays +
        "-day freshness threshold (" + fresh.reason + "). [E:" + item.evidenceId + "]"
      );
    }
  }

  const text = sentences.join(" ").trim();
  if (!text) {
    return { text: "", citations: [], status: "unavailable", modelId: DETERMINISTIC_MODEL };
  }
  assertNoAdvice(text);
  return {
    text,
    citations: citationsFromText(text, evidence),
    status: "evidence-only",
    modelId: DETERMINISTIC_MODEL
  };
}

function scoreConfidence({ evidence, requestedIds, now = new Date() }) {
  if (!evidence.length) {
    return {
      score: 0,
      breakdown: { completeness: 0, recency: 0, authority: 0, statusQuality: 0 }
    };
  }
  const requested = requestedIds.length ? requestedIds : evidence.map((item) => item.evidenceId);
  const present = requested.filter((id) => evidence.some((item) => item.evidenceId === id)).length;
  const completeness = requested.length ? present / requested.length : 0;
  const recency = evidence.filter((item) => !evaluateFreshness(item, now).stale).length / evidence.length;
  const authority = evidence.reduce((sum, item) => sum + (AUTHORITY_SCORES[item.authority] ?? AUTHORITY_SCORES.unknown), 0) / evidence.length;
  const statusQuality = evidence.reduce((sum, item) => sum + (STATUS_QUALITY[item.status] ?? 0), 0) / evidence.length;
  const score = clamp(0.4 * completeness + 0.3 * recency + 0.2 * authority + 0.1 * statusQuality);
  return {
    score: round2(score),
    breakdown: {
      completeness: round2(completeness),
      recency: round2(recency),
      authority: round2(authority),
      statusQuality: round2(statusQuality)
    }
  };
}

function validFx(fx, fromCurrency, toCurrency) {
  return !!fx && typeof fx === "object" &&
    String(fx.from || "").toUpperCase() === String(fromCurrency || "").toUpperCase() &&
    String(fx.to || "").toUpperCase() === String(toCurrency || "").toUpperCase() &&
    Number.isFinite(Number(fx.rate)) && Number(fx.rate) > 0 &&
    parseDate(fx.asOf) !== null &&
    typeof fx.source === "string" && fx.source.trim().length > 0;
}

function comparisonRefusal(base, compare, reasons) {
  return {
    comparable: false,
    metric: base.metric,
    unit: base.unit,
    currency: base.currency,
    denominator: base.denominator,
    baseId: base.evidenceId,
    compareId: compare.evidenceId,
    base: {
      evidenceId: base.evidenceId,
      periodFrom: base.periodFrom,
      periodTo: base.periodTo,
      status: base.status
    },
    compare: {
      evidenceId: compare.evidenceId,
      periodFrom: compare.periodFrom,
      periodTo: compare.periodTo,
      status: compare.status
    },
    rows: [],
    reasons,
    citations: [citationFor(base), citationFor(compare)]
  };
}

function compareEvidence(baseInput, compareInput, options = {}) {
  const base = normalizeEvidence(baseInput);
  const compare = normalizeEvidence(compareInput);
  const reasons = [];
  if (base.evidenceId === compare.evidenceId) { reasons.push("Choose two different evidence items."); }
  if (normalizeToken(base.metric) !== normalizeToken(compare.metric)) { reasons.push("Metrics differ; comparison was not run."); }
  if (base.value === null || compare.value === null) { reasons.push("One or both values are unavailable."); }
  if (["missing", "estimated", "stale"].includes(base.status) || ["missing", "estimated", "stale"].includes(compare.status)) {
    reasons.push("Estimated, stale or missing evidence is not comparable.");
  }
  if (base.status !== compare.status) {
    reasons.push("Evidence states differ (" + base.status + " versus " + compare.status + ").");
  }
  if (!base.denominator || !compare.denominator) {
    reasons.push("A denominator is missing; comparison was not run.");
  } else if (normalizeToken(base.denominator) !== normalizeToken(compare.denominator)) {
    reasons.push("Denominators differ (" + base.denominator + " versus " + compare.denominator + ").");
  }
  if (!base.unit || !compare.unit || normalizeToken(base.unit) !== normalizeToken(compare.unit)) {
    reasons.push("Units differ (" + (base.unit || "missing") + " versus " + (compare.unit || "missing") + ").");
  }
  if (!base.currency || !compare.currency) {
    reasons.push("A currency is missing; comparison was not run.");
  }
  let fx = null;
  if (base.currency && compare.currency && normalizeToken(base.currency) !== normalizeToken(compare.currency)) {
    if (validFx(options.fx, compare.currency, base.currency)) {
      fx = {
        from: String(options.fx.from).toUpperCase(),
        to: String(options.fx.to).toUpperCase(),
        rate: Number(options.fx.rate),
        asOf: String(options.fx.asOf),
        source: String(options.fx.source)
      };
    } else {
      reasons.push("Currencies differ and no labeled FX conversion was supplied.");
    }
  }
  if (!isHttpsUrl(base.sourceUrl) || !isHttpsUrl(compare.sourceUrl)) {
    reasons.push("Both evidence items need an HTTPS source URL for a cited comparison.");
  }

  const baseFrom = parseDate(base.periodFrom);
  const baseTo = parseDate(base.periodTo);
  const compareFrom = parseDate(compare.periodFrom);
  const compareTo = parseDate(compare.periodTo);
  if ([baseFrom, baseTo, compareFrom, compareTo].some((value) => value === null)) {
    reasons.push("A reporting period is missing or invalid; comparison was not run.");
  } else {
    if (baseFrom > baseTo || compareFrom > compareTo) { reasons.push("A reporting period is inverted."); }
    if (!(compareTo < baseFrom)) { reasons.push("Reporting periods overlap; comparison was not run."); }
    const baseDays = dayCount(baseFrom, baseTo) + 1;
    const compareDays = dayCount(compareFrom, compareTo) + 1;
    if (Math.abs(baseDays - compareDays) > 2) {
      reasons.push("Reporting periods have different lengths (" + baseDays + " versus " + compareDays + " days).");
    }
  }

  if (reasons.length) { return comparisonRefusal(base, compare, reasons); }

  const compareValue = fx ? compare.value * fx.rate : compare.value;
  const absolute = round2(base.value - compareValue);
  const changePct = compareValue === 0 ? null : round2((absolute / Math.abs(compareValue)) * 100);
  const row = {
    metric: base.metric,
    unit: base.unit,
    currency: base.currency,
    denominator: base.denominator,
    base: base.value,
    compare: compareValue,
    absolute,
    changePct,
    status: base.status === "sample" ? "sample" : "curated",
    citation: [base.citation, compare.citation].filter(Boolean).join(" · ")
  };
  return {
    comparable: true,
    metric: base.metric,
    unit: base.unit,
    currency: base.currency,
    denominator: base.denominator,
    status: row.status,
    base: {
      evidenceId: base.evidenceId,
      value: base.value,
      periodFrom: base.periodFrom,
      periodTo: base.periodTo,
      status: base.status
    },
    compare: {
      evidenceId: compare.evidenceId,
      value: compare.value,
      convertedValue: compareValue,
      periodFrom: compare.periodFrom,
      periodTo: compare.periodTo,
      status: compare.status
    },
    absolute,
    changePct,
    fx,
    rows: [row],
    reasons: [],
    citations: [citationFor(base), citationFor(compare)]
  };
}

function onDeviceRequired({ scope, evidence, missingEvidence, staleEvidence, prompt, now, reasons, comparison }) {
  return {
    scope,
    summary: "",
    citations: [],
    confidence: 0,
    confidenceBreakdown: { completeness: 0, recency: 0, authority: 0, statusQuality: 0 },
    missingEvidence,
    staleEvidence,
    modelId: ON_DEVICE_MODEL,
    promptVersion: prompt.ref,
    generatedAt: toDate(now).toISOString(),
    asOf: latestAsOf(evidence),
    status: "on-device-required",
    privacy: "private",
    evidenceIds: evidence.map((item) => item.evidenceId),
    evidenceCount: evidence.length,
    briefingId: briefingId(scope, evidence, prompt.ref, ON_DEVICE_MODEL),
    comparison: comparison || null,
    reasons,
    disclaimer: DISCLAIMER
  };
}

function latestAsOf(evidence) {
  let latest = null;
  for (const item of evidence) {
    const parsed = parseDate(item.publishedAt);
    if (parsed !== null && (latest === null || parsed > latest)) { latest = parsed; }
  }
  return latest === null ? null : new Date(latest).toISOString().slice(0, 10);
}

function briefingId(scope, evidence, promptVersion, modelId) {
  return "brief-" + sha256(stableStringify({
    scope,
    evidenceIds: evidence.map((item) => item.evidenceId).sort(),
    promptVersion,
    modelId
  })).slice(0, 16);
}

async function compileBriefing(options = {}) {
  const scope = String(options.scope || "research").toLowerCase();
  if (!BRIEFING_SCOPES.includes(scope)) { fail("Unknown briefing scope: " + scope, "BRIEFING_SCOPE"); }
  const now = toDate(options.now);
  const allEvidence = (Array.isArray(options.evidence) ? options.evidence : []).map(normalizeEvidence);
  const requestedIds = uniqueStrings(options.requestedEvidenceIds || []);
  const prompt = getPrompt(options.promptId || defaultPromptFor(scope, options.comparison));
  const selected = requestedIds.length
    ? allEvidence.filter((item) => requestedIds.includes(item.evidenceId))
    : selectForScope(allEvidence, scope, { now, tickers: options.tickers || [], todayWindowDays: options.todayWindowDays });
  const privacy = classifyPrivacy(selected);
  const usable = selected.filter((item) => isHttpsUrl(item.sourceUrl));
  const missingEvidence = uniqueStrings([
    ...requestedIds.filter((id) => !selected.some((item) => item.evidenceId === id)),
    ...selected.filter((item) => !usable.includes(item) || item.status === "missing").map((item) => item.evidenceId)
  ]);
  const staleEvidence = usable.filter((item) => evaluateFreshness(item, now).stale).map((item) => item.evidenceId);

  let comparisonResult = null;
  if (options.comparison) {
    const base = options.comparison.base;
    const compare = options.comparison.compare;
    comparisonResult = compareEvidence(base, compare, { fx: options.comparison.fx });
  }

  if (privacy === "private") {
    if (!options.allowPrivate) {
      return onDeviceRequired({
        scope, evidence: selected, missingEvidence, staleEvidence, prompt, now, comparison: comparisonResult,
        reasons: ["Private portfolio evidence is only processed on the device. No hosted AI request was made."]
      });
    }
    if (!options.adapter || typeof options.adapter.answerPrivate !== "function") {
      return onDeviceRequired({
        scope, evidence: selected, missingEvidence, staleEvidence, prompt, now, comparison: comparisonResult,
        reasons: ["The on-device Apple Foundation Models bridge is not available in this process."]
      });
    }
    const privatePrompt = getPrompt("private.portfolio");
    const privateResult = await options.adapter.answerPrivate(
      options.question || "Summarize the selected private evidence.",
      { scope, evidence: selected },
      { promptVersion: privatePrompt.ref, confidence: 0 }
    );
    if (privateResult.text && validateCitedText(privateResult.text, selected.map((item) => item.evidenceId)).ok) {
      const result = {
        scope,
        summary: privateResult.text,
        citations: citationsFromText(privateResult.text, selected),
        confidence: 0,
        confidenceBreakdown: { completeness: 0, recency: 0, authority: 0, statusQuality: 0 },
        missingEvidence,
        staleEvidence,
        modelId: privateResult.modelId || ON_DEVICE_MODEL,
        promptVersion: privatePrompt.ref,
        generatedAt: now.toISOString(),
        asOf: latestAsOf(selected),
        status: "on-device",
        privacy: "private",
        evidenceIds: selected.map((item) => item.evidenceId),
        evidenceCount: selected.length,
        briefingId: briefingId(scope, selected, privatePrompt.ref, privateResult.modelId || ON_DEVICE_MODEL),
        comparison: comparisonResult,
        reasons: [],
        disclaimer: DISCLAIMER
      };
      recordGeneration(options.log, result, "private");
      return result;
    }
    return onDeviceRequired({
      scope, evidence: selected, missingEvidence, staleEvidence, prompt: privatePrompt, now, comparison: comparisonResult,
      reasons: [privateResult.reasons?.[0] || "The on-device response did not cite every evidence-bound sentence."]
    });
  }

  const confidence = scoreConfidence({ evidence: usable, requestedIds: requestedIds.length ? requestedIds : selected.map((item) => item.evidenceId), now });
  const deterministic = (documents, requestOptions = {}) => summarizeEvidence({
    evidence: documents,
    comparison: requestOptions.comparison ?? comparisonResult,
    now
  });

  let summaryResult;
  if (options.adapter && typeof options.adapter.summarizePublic === "function") {
    summaryResult = await options.adapter.summarizePublic(usable, {
      promptVersion: prompt.ref,
      systemPrompt: prompt.template,
      scope,
      question: options.question || "",
      comparison: comparisonResult,
      confidence: confidence.score,
      missingEvidence,
      staleEvidence,
      generatedAt: now.toISOString(),
      deterministicSummarizer: deterministic
    });
    if (!summaryResult.text || !validateCitedText(summaryResult.text, usable.map((item) => item.evidenceId)).ok) {
      const fallback = deterministic(usable, { comparison: comparisonResult });
      summaryResult = {
        ...fallback,
        status: fallback.status,
        modelId: fallback.modelId || DETERMINISTIC_MODEL,
        promptVersion: prompt.ref,
        reasons: summaryResult.reasons || []
      };
    }
  } else {
    summaryResult = deterministic(usable, { comparison: comparisonResult });
  }

  const reasons = [...(summaryResult.reasons || [])];
  if (comparisonResult && !comparisonResult.comparable) {
    reasons.push(...comparisonResult.reasons);
  }
  if (!selected.length) { reasons.push("No saved evidence matched the requested scope."); }
  if (missingEvidence.length) { reasons.push("Some requested evidence is missing or lacks a usable HTTPS citation."); }
  if (staleEvidence.length) { reasons.push("Some evidence is past its freshness threshold."); }

  const result = {
    scope,
    summary: summaryResult.text || "",
    citations: citationsFromText(summaryResult.text || "", usable),
    confidence: confidence.score,
    confidenceBreakdown: confidence.breakdown,
    missingEvidence,
    staleEvidence,
    modelId: summaryResult.modelId || DETERMINISTIC_MODEL,
    promptVersion: prompt.ref,
    generatedAt: now.toISOString(),
    asOf: latestAsOf(usable),
    status: summaryResult.text ? (summaryResult.status || "evidence-only") : "unavailable",
    privacy,
    evidenceIds: usable.map((item) => item.evidenceId),
    evidenceCount: usable.length,
    briefingId: briefingId(scope, usable, prompt.ref, summaryResult.modelId || DETERMINISTIC_MODEL),
    comparison: comparisonResult,
    reasons: [...new Set(reasons)],
    disclaimer: DISCLAIMER
  };
  recordGeneration(options.log, result, "public");
  return result;
}

function recordGeneration(log, result, privacy) {
  if (!log || typeof log.record !== "function") { return; }
  log.record({
    at: result.generatedAt,
    modelId: result.modelId,
    promptVersion: result.promptVersion,
    evidenceIds: privacy === "private" ? [] : result.evidenceIds,
    evidenceCount: result.evidenceCount,
    confidence: result.confidence,
    missingEvidence: privacy === "private" ? [] : result.missingEvidence,
    staleEvidence: privacy === "private" ? [] : result.staleEvidence,
    status: result.status,
    privacy
  });
}

function createGenerationLog(limit = 200) {
  const entries = [];
  return {
    record(entry) {
      const privacy = entry.privacy === "private" ? "private" : "public";
      const safe = {
        at: String(entry.at || new Date().toISOString()),
        modelId: String(entry.modelId || ""),
        promptVersion: String(entry.promptVersion || ""),
        evidenceIds: privacy === "private" ? [] : (Array.isArray(entry.evidenceIds) ? entry.evidenceIds.map(String).slice(0, MAX_REQUESTED_EVIDENCE) : []),
        evidenceCount: Number.isFinite(Number(entry.evidenceCount)) ? Number(entry.evidenceCount) : 0,
        confidence: Number.isFinite(Number(entry.confidence)) ? Number(entry.confidence) : 0,
        missingEvidence: privacy === "private" ? [] : (Array.isArray(entry.missingEvidence) ? entry.missingEvidence.map(String).slice(0, MAX_REQUESTED_EVIDENCE) : []),
        staleEvidence: privacy === "private" ? [] : (Array.isArray(entry.staleEvidence) ? entry.staleEvidence.map(String).slice(0, MAX_REQUESTED_EVIDENCE) : []),
        status: String(entry.status || ""),
        privacy
      };
      entries.push(Object.freeze(safe));
      while (entries.length > limit) { entries.shift(); }
      return { ...safe };
    },
    snapshot() { return entries.map((entry) => ({ ...entry })); },
    clear() { entries.length = 0; }
  };
}

const generationLog = createGenerationLog();

function legacyBriefingFromCompiled(compiled) {
  return {
    id: compiled.briefingId,
    scope: compiled.scope,
    asOf: compiled.asOf || "",
    status: compiled.status,
    items: (compiled.citations || []).slice(0, 6).map((citation) => ({
      id: citation.evidenceId,
      kind: "evidence",
      headline: citation.documentTitle || "Saved evidence",
      detail: citation.pageOrSection || "Cited public evidence from the research desk.",
      documentIds: [citation.documentId || citation.evidenceId],
      publishedAt: citation.publishedAt || "",
      freshness: citation.status
    }))
  };
}

async function compileDeskBriefing(options = {}) {
  const data = options.data || {};
  const scope = String(options.scope || "today").toLowerCase();
  if (!BRIEFING_SCOPES.includes(scope)) { fail("Unknown briefing scope: " + scope, "BRIEFING_SCOPE"); }
  const evidence = evidenceFromDesk(data);
  const requestedIds = uniqueStrings(options.evidenceIds || options.evidence || []);
  const adapter = options.adapter || createAIAdapter({
    hosted: { env: options.env || {}, fetchImpl: options.fetchImpl || (typeof fetch === "function" ? fetch : null) }
  });
  const result = await compileBriefing({
    scope,
    evidence,
    requestedEvidenceIds: requestedIds,
    tickers: options.tickers || [],
    todayWindowDays: options.todayWindowDays,
    now: options.now,
    adapter,
    promptId: options.promptId,
    question: options.question,
    log: options.log === undefined ? generationLog : options.log,
    allowPrivate: false
  });
  return { ...result, asOf: result.asOf || data.asOf || null, notice: data.notice || "" };
}

function briefingEnvelope(data, compiled) {
  return {
    version: 1,
    status: compiled.status,
    notice: data.notice || "",
    asOf: compiled.asOf || data.asOf || "",
    generatedAt: compiled.generatedAt,
    briefing: legacyBriefingFromCompiled(compiled),
    compiled
  };
}

function resolveDeskEvidence(data, reference) {
  const text = String(reference || "");
  if (!text) { return null; }
  return evidenceFromDesk(data).find((item) => item.evidenceId === text || item.documentId === text) || null;
}

async function handleAnalyses(options = {}) {
  const body = options.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, body: { error: "Send a JSON analysis request." } };
  }
  const scope = String(body.scope || "research").toLowerCase();
  if (!BRIEFING_SCOPES.includes(scope)) {
    return { status: 400, body: { error: "Choose a supported briefing scope.", code: "BRIEFING_SCOPE" } };
  }
  if (scope === "portfolio" || body.private === true) {
    return {
      status: 403,
      body: {
        error: "Private portfolio analysis runs on the device with Apple Foundation Models. No hosted request was made.",
        code: "ON_DEVICE_REQUIRED"
      }
    };
  }
  const kind = String(body.kind || "explain").toLowerCase();
  if (!ANALYSIS_KINDS.includes(kind)) {
    return { status: 400, body: { error: "Choose compare or explain.", code: "ANALYSIS_KIND" } };
  }
  const evidenceIds = uniqueStrings(body.evidenceIds || body.evidence || []);
  const baseId = String(body.base || body.baseId || "");
  const compareId = String(body.compare || body.compareId || "");
  const data = options.data || {};
  const now = toDate(options.now);

  let comparison = null;
  if (kind === "compare") {
    if (!baseId || !compareId) {
      return { status: 400, body: { error: "Choose two evidence items to compare.", code: "COMPARISON_EVIDENCE" } };
    }
    const base = resolveDeskEvidence(data, baseId);
    const compare = resolveDeskEvidence(data, compareId);
    if (!base || !compare) {
      return { status: 404, body: { error: "One or both evidence items are unavailable.", code: "EVIDENCE_NOT_FOUND" } };
    }
    comparison = { base, compare, fx: body.fx };
  }

  const question = typeof body.question === "string" ? body.question.slice(0, 500) : "";
  const adapter = options.adapter || createAIAdapter({
    hosted: { env: options.env || {}, fetchImpl: options.fetchImpl || (typeof fetch === "function" ? fetch : null) }
  });
  const requested = kind === "compare" ? uniqueStrings([...evidenceIds, baseId, compareId]) : evidenceIds;
  const promptId = kind === "compare" ? "public.comparison" : "public.analysis";
  const compiled = await compileBriefing({
    scope,
    evidence: evidenceFromDesk(data),
    requestedEvidenceIds: requested,
    now,
    adapter,
    promptId,
    comparison,
    question,
    log: options.log === undefined ? generationLog : options.log,
    allowPrivate: false
  });
  const analysisId = "analysis-" + sha256(stableStringify({
    kind,
    scope,
    evidenceIds: requested.slice().sort(),
    baseId,
    compareId,
    promptVersion: compiled.promptVersion,
    modelId: compiled.modelId
  })).slice(0, 16);
  return {
    status: 200,
    body: {
      version: 1,
      analysisId,
      kind,
      ...compiled,
      disclaimer: DISCLAIMER
    }
  };
}

module.exports = {
  ANALYSES_PREFIX,
  BRIEFING_SCOPES,
  ANALYSIS_KINDS,
  FRESHNESS_DAYS,
  AUTHORITY_SCORES,
  STATUS_QUALITY,
  DISCLAIMER,
  PROMPT_REGISTRY,
  getPrompt,
  listPrompts,
  verifyPrompt,
  assertPromptIntegrity,
  normalizeEvidence,
  evidenceFromDesk,
  freshnessThreshold,
  evaluateFreshness,
  classifyPrivacy,
  compareEvidence,
  scoreConfidence,
  summarizeEvidence,
  citationFor,
  citationsFromText,
  compileBriefing,
  compileDeskBriefing,
  briefingEnvelope,
  legacyBriefingFromCompiled,
  handleAnalyses,
  createGenerationLog,
  generationLog,
  recordGeneration,
  resolveDeskEvidence
};
