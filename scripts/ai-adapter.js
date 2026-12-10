/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/ai-adapter.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

/*
 * Vendor-neutral AI transport for Ziidi Assist.
 *
 * The backend knows only this adapter contract. Private portfolio reasoning is
 * delegated to an injected on-device bridge (Apple Foundation Models). Public
 * document summarization may use a hosted free-tier provider when the operator
 * explicitly enables it and supplies a key in the server environment.
 *
 * No key, prompt text, question text or private evidence is written to logs.
 */

const crypto = require("node:crypto");

const PROTOCOL_VERSION = 1;
const ON_DEVICE_MODEL = "apple-foundation-models";
const DETERMINISTIC_MODEL = "deterministic-evidence";
const MAX_PUBLIC_DOCUMENTS = 40;
const MAX_FIELD_LENGTH = 2_000;
const MAX_HOSTED_RESPONSE_CHARS = 8_000;
const MAX_HOSTED_BODY_BYTES = 48 * 1024;
const HOSTED_TIMEOUT_MS = 15_000;

const HOSTED_PROVIDERS = Object.freeze({
  groq: Object.freeze({
    id: "groq",
    label: "Groq free tier",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "llama-3.3-70b-versatile",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    freeTier: true
  }),
  together: Object.freeze({
    id: "together",
    label: "Together AI free endpoint",
    endpoint: "https://api.together.xyz/v1/chat/completions",
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo-Free",
    keyEnv: "TOGETHER_API_KEY",
    modelEnv: "TOGETHER_MODEL",
    freeTier: true
  }),
  openrouter: Object.freeze({
    id: "openrouter",
    label: "OpenRouter free model",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    freeTier: true
  })
});

const PUBLIC_EVIDENCE_FIELDS = Object.freeze([
  "evidenceId", "documentId", "sourceKey", "title", "documentTitle", "issuer",
  "ticker", "publishedAt", "periodFrom", "periodTo", "currency", "unit",
  "denominator", "value", "status", "citation", "type", "metric", "excerpt"
]);

const PRIVATE_KEYS = Object.freeze([
  "accountId", "account_id", "portfolioId", "portfolio_id", "userId", "user_id",
  "deviceId", "device_id", "deviceToken", "device_token", "receipt",
  "receiptId", "receipt_id", "mpesa", "mpesaReceipt", "mpesa_receipt",
  "holdings", "positions", "trades", "ledger", "accountNumber", "account_number"
]);

const ADVICE_RULES = Object.freeze([
  { id: "trade-verb", pattern: /\b(?:buy|sell)\b/i },
  { id: "urgency", pattern: /\b(?:urgent|urgently|act now|don't miss|do not miss|limited time|hurry)\b/i },
  { id: "recommendation", pattern: /\b(?:recommend|recommendation|price target|target price|should invest|must invest)\b/i },
  { id: "prediction", pattern: /\b(?:forecast|forecasted|prediction|predict|will rise|will fall|expected to rise|expected to fall|guaranteed return)\b/i }
]);

function fail(message, code = "AI_ADAPTER_ERROR", status = 422) {
  throw Object.assign(new Error(message), { code, status });
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function stableStringify(value) {
  if (value === null || value === undefined) { return "null"; }
  if (typeof value === "number") { return Number.isFinite(value) ? String(value) : "null"; }
  if (typeof value === "string" || typeof value === "boolean") { return JSON.stringify(value); }
  if (value instanceof Date) { return JSON.stringify(value.toISOString()); }
  if (Array.isArray(value)) { return "[" + value.map(stableStringify).join(",") + "]"; }
  if (typeof value === "object") {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return "{" + keys.map((key) => JSON.stringify(key) + ":" + stableStringify(value[key])).join(",") + "}";
  }
  return "null";
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") { return null; }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) { return false; }
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch { return false; }
}

function redactPII(value) {
  if (typeof value !== "string") { return value; }
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/(?:\+?254|0)\s?7\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, "[redacted-phone]")
    .replace(/\b[A-Z]{3}[A-Z0-9]{7}\b/g, "[redacted-receipt]")
    .replace(/\b(?:account|acct|a\/c)\s*[:#-]?\s*\d{6,}\b/gi, "[redacted-account]")
    .replace(/\b[a-f0-9]{32,}\b/gi, "[redacted-token]");
}

function sanitizeText(value, maxLength = MAX_FIELD_LENGTH) {
  if (typeof value !== "string") { return ""; }
  return redactPII(value.trim()).slice(0, maxLength);
}

function isPrivateEvidence(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) { return true; }
  if (item.privacy === "private" || item.visibility === "private" || item.scope === "private") { return true; }
  if (PRIVATE_KEYS.some((key) => {
    if (!Object.prototype.hasOwnProperty.call(item, key)) { return false; }
    const value = item[key];
    return value !== undefined && value !== null && value !== "";
  })) { return true; }
  const id = String(item.evidenceId || item.id || "");
  if (/^(?:private|account|user|device):/i.test(id)) { return true; }
  return false;
}

function assertPublicEvidence(documents, options = {}) {
  const list = Array.isArray(documents) ? documents : [documents];
  if (!list.length) { fail("At least one public evidence item is required.", "EVIDENCE_REQUIRED"); }
  if (list.length > MAX_PUBLIC_DOCUMENTS) {
    fail("Too many public evidence items for one hosted request.", "EVIDENCE_LIMIT");
  }
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      fail("Public evidence must be an object.", "EVIDENCE_INVALID");
    }
    if (isPrivateEvidence(item)) {
      fail("Private portfolio evidence cannot be sent to a hosted AI service.", "PRIVATE_EVIDENCE_REJECTED", 403);
    }
    const evidenceId = String(item.evidenceId || item.id || "");
    if (!evidenceId) { fail("Public evidence requires an evidenceId.", "EVIDENCE_ID_REQUIRED"); }
    if (options.requireUrls !== false) {
      const sourceUrl = item.sourceUrl || item.url;
      if (!isHttpsUrl(sourceUrl)) {
        fail("Public evidence requires an HTTPS source URL before hosted summarization.", "PUBLIC_SOURCE_REQUIRED", 403);
      }
    }
    if (item.value !== null && item.value !== undefined && !Number.isFinite(Number(item.value))) {
      fail("Public evidence contains a non-finite value.", "EVIDENCE_VALUE_INVALID");
    }
  }
  return true;
}

function sanitizePublicEvidence(item) {
  const output = {};
  for (const field of PUBLIC_EVIDENCE_FIELDS) {
    const value = item[field];
    if (value === null || value === undefined) { continue; }
    if (field === "value") {
      const numeric = numberOrNull(value);
      if (numeric !== null) { output.value = numeric; }
      continue;
    }
    if (typeof value === "number") {
      if (Number.isFinite(value)) { output[field] = value; }
      continue;
    }
    const text = sanitizeText(String(value));
    if (text) { output[field] = text; }
  }
  output.evidenceId = sanitizeText(String(item.evidenceId || item.id || ""), 160);
  output.sourceUrl = sanitizeText(String(item.sourceUrl || item.url || ""), 500);
  return output;
}

function sanitizeForHosted(documents) {
  const list = (Array.isArray(documents) ? documents : [documents]).slice(0, MAX_PUBLIC_DOCUMENTS);
  const evidence = list.map(sanitizePublicEvidence);
  const payload = { evidence };
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  if (bytes > MAX_HOSTED_BODY_BYTES) {
    fail("The public evidence payload is too large for a hosted request.", "HOSTED_PAYLOAD_TOO_LARGE");
  }
  return payload;
}

function findAdvice(text) {
  if (typeof text !== "string" || !text) { return []; }
  const matches = [];
  for (const rule of ADVICE_RULES) {
    const match = text.match(rule.pattern);
    if (match) { matches.push({ rule: rule.id, text: match[0] }); }
  }
  return matches;
}

function assertNoAdvice(text) {
  const matches = findAdvice(text);
  if (matches.length) {
    fail("The generated text contains trade advice, urgency or a prediction.", "ADVICE_BOUNDARY");
  }
  return true;
}

function citationMarkers(text) {
  return [...String(text || "").matchAll(/\[E:([^\]]+)\]/g)].map((match) => match[1].trim()).filter(Boolean);
}

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function validateCitedText(text, allowedEvidenceIds) {
  const allowed = new Set((allowedEvidenceIds || []).map(String));
  const sentences = splitSentences(text);
  if (!sentences.length) { return { ok: false, reason: "empty" }; }
  for (const sentence of sentences) {
    const markers = citationMarkers(sentence);
    if (!markers.length) { return { ok: false, reason: "uncited-sentence", sentence }; }
    const unknown = markers.find((id) => !allowed.has(id));
    if (unknown) { return { ok: false, reason: "unknown-citation", evidenceId: unknown }; }
  }
  return { ok: true };
}

function hostedEnabled(env) {
  return env?.AI_HOSTED_ENABLED === "1" || env?.AI_HOSTED_ENABLED === "true";
}

function resolveHostedProvider(env = {}) {
  if (!hostedEnabled(env)) { return null; }
  const explicit = String(env.AI_HOSTED_PROVIDER || "").trim().toLowerCase();
  const configuredOrder = String(env.AI_HOSTED_PROVIDER_ORDER || "groq,together,openrouter")
    .split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  const order = explicit ? [explicit] : configuredOrder;
  for (const id of order) {
    const provider = HOSTED_PROVIDERS[id];
    if (!provider) { continue; }
    const key = env[provider.keyEnv];
    if (typeof key === "string" && key.trim()) {
      return { ...provider, key: key.trim(), model: String(env[provider.modelEnv] || provider.defaultModel) };
    }
  }
  return null;
}

function providerStatus(env = {}) {
  return Object.values(HOSTED_PROVIDERS).map((provider) => ({
    id: provider.id,
    label: provider.label,
    freeTier: provider.freeTier,
    enabled: hostedEnabled(env),
    configured: !!(env[provider.keyEnv] && String(env[provider.keyEnv]).trim())
  }));
}

function safeError(error, secret = "") {
  let message = String(error?.message || error || "Hosted AI request failed.");
  if (secret) { message = message.split(secret).join("[redacted-key]"); }
  return redactPII(message).slice(0, 240);
}

function extractHostedText(payload) {
  return payload?.choices?.[0]?.message?.content ??
    payload?.response ??
    payload?.output?.filter((item) => item.type === "message")
      ?.flatMap((item) => item.content || [])
      ?.filter((part) => part.type === "output_text")
      ?.map((part) => part.text).join("") ?? "";
}

function parseJsonObject(text) {
  const cleaned = String(text || "").trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try { return JSON.parse(cleaned); } catch { return null; }
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs = HOSTED_TIMEOUT_MS) {
  if (typeof AbortController !== "function") { return fetchImpl(url, init); }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callHosted(provider, documents, options = {}) {
  const payload = sanitizeForHosted(documents);
  const systemPrompt = String(options.systemPrompt || "").trim();
  if (!systemPrompt) { fail("A versioned system prompt is required.", "PROMPT_REQUIRED"); }
  const userPayload = {
    scope: String(options.scope || "public"),
    question: sanitizeText(options.question || "", 500),
    evidence: payload.evidence
  };
  const body = {
    model: provider.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify(userPayload) }
    ],
    temperature: 0.2,
    max_tokens: 700
  };
  const response = await fetchWithTimeout(provider.fetchImpl || provider.fetch, provider.endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + provider.key,
      ...(provider.id === "openrouter" ? { "HTTP-Referer": "https://ziidiassist.local", "X-Title": "Ziidi Assist Research Desk" } : {})
    },
    body: JSON.stringify(body)
  });
  if (!response || !response.ok) {
    fail("Hosted AI returned HTTP " + (response?.status || "unknown") + ".", "HOSTED_HTTP_ERROR", 503);
  }
  const raw = await response.text();
  if (raw.length > MAX_HOSTED_RESPONSE_CHARS * 2) {
    fail("Hosted AI response exceeded the size limit.", "HOSTED_RESPONSE_TOO_LARGE");
  }
  let envelope;
  try { envelope = JSON.parse(raw); } catch { fail("Hosted AI returned malformed JSON.", "HOSTED_MALFORMED"); }
  const content = extractHostedText(envelope);
  if (typeof content !== "string" || !content.trim() || content.length > MAX_HOSTED_RESPONSE_CHARS) {
    fail("Hosted AI returned no usable text.", "HOSTED_EMPTY");
  }
  const parsed = parseJsonObject(content);
  if (!parsed || typeof parsed.summary !== "string") {
    fail("Hosted AI did not return the required summary object.", "HOSTED_SCHEMA");
  }
  const summary = parsed.summary.trim();
  if (!summary || summary.length > 4_000) { fail("Hosted summary length is invalid.", "HOSTED_LENGTH"); }
  assertNoAdvice(summary);
  const evidenceIds = (Array.isArray(parsed.citedEvidenceIds) ? parsed.citedEvidenceIds : [])
    .map(String).filter(Boolean);
  const allowedIds = payload.evidence.map((item) => item.evidenceId);
  if (evidenceIds.some((id) => !allowedIds.includes(id))) {
    fail("Hosted AI cited evidence outside the supplied set.", "HOSTED_CITATION");
  }
  const cited = [...new Set(citationMarkers(summary).concat(evidenceIds))];
  if (cited.some((id) => !allowedIds.includes(id))) {
    fail("Hosted AI cited evidence outside the supplied set.", "HOSTED_CITATION");
  }
  const citationCheck = validateCitedText(summary, allowedIds);
  if (!citationCheck.ok) {
    fail("Hosted AI text did not cite every sentence.", "HOSTED_CITATION");
  }
  return {
    text: summary,
    modelId: provider.id + "/" + provider.model,
    evidenceIds: cited.length ? cited : allowedIds,
    status: "ai-assisted",
    privacy: "public",
    reasons: []
  };
}

function normalizeResult(raw, fallback = {}) {
  const text = typeof raw?.text === "string" ? raw.text.trim() : "";
  return {
    text,
    modelId: String(raw?.modelId || fallback.modelId || DETERMINISTIC_MODEL),
    promptVersion: String(raw?.promptVersion || fallback.promptVersion || ""),
    evidenceIds: Array.isArray(raw?.evidenceIds) ? [...new Set(raw.evidenceIds.map(String))] : (fallback.evidenceIds || []),
    confidence: Number.isFinite(Number(raw?.confidence)) ? Number(raw.confidence) : (Number.isFinite(Number(fallback.confidence)) ? Number(fallback.confidence) : 0),
    missingEvidence: Array.isArray(raw?.missingEvidence) ? raw.missingEvidence.map(String) : (fallback.missingEvidence || []),
    staleEvidence: Array.isArray(raw?.staleEvidence) ? raw.staleEvidence.map(String) : (fallback.staleEvidence || []),
    citations: Array.isArray(raw?.citations) ? raw.citations : (fallback.citations || []),
    status: String(raw?.status || fallback.status || (text ? "ok" : "unavailable")),
    privacy: String(raw?.privacy || fallback.privacy || "public"),
    reasons: Array.isArray(raw?.reasons) ? raw.reasons.map(String) : (fallback.reasons || []),
    generatedAt: String(raw?.generatedAt || fallback.generatedAt || new Date().toISOString())
  };
}

function collectEvidenceIds(value, output = new Set(), depth = 0) {
  if (!value || depth > 6) { return [...output]; }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 200)) { collectEvidenceIds(item, output, depth + 1); }
    return [...output];
  }
  if (typeof value !== "object") { return [...output]; }
  if (typeof value.evidenceId === "string" && value.evidenceId.trim()) {
    output.add(value.evidenceId.trim());
  }
  for (const key of Object.keys(value)) {
    if (key === "evidenceId") { continue; }
    collectEvidenceIds(value[key], output, depth + 1);
  }
  return [...output].slice(0, 50);
}

function createAIAdapter(options = {}) {
  const hosted = options.hosted || {};
  const env = hosted.env || {};
  const fetchImpl = hosted.fetchImpl || (typeof fetch === "function" ? fetch : null);
  const privateBridge = typeof options.privateBridge === "function" ? options.privateBridge : null;
  const defaultPromptVersion = String(options.promptVersion || "public.briefing@1");

  async function answerPrivate(question, evidenceSnapshot, requestOptions = {}) {
    const promptVersion = String(requestOptions.promptVersion || "private.portfolio@1");
    const evidenceIds = collectEvidenceIds(evidenceSnapshot);
    const safeQuestion = sanitizeText(question, 1_200);
    if (!safeQuestion) {
      return normalizeResult({
        status: "invalid", modelId: ON_DEVICE_MODEL, promptVersion, evidenceIds,
        privacy: "private", reasons: ["A non-empty question is required."]
      });
    }
    if (!privateBridge) {
      return normalizeResult({
        status: "on-device-required", modelId: ON_DEVICE_MODEL, promptVersion, evidenceIds,
        privacy: "private", reasons: ["Private portfolio reasoning requires the on-device Apple Foundation Models bridge."]
      });
    }
    try {
      const raw = await privateBridge({
        question: safeQuestion,
        evidenceSnapshot,
        options: { ...requestOptions, promptVersion, privacy: "private" }
      });
      const normalized = normalizeResult(
        typeof raw === "string" ? { text: raw } : raw,
        { modelId: ON_DEVICE_MODEL, promptVersion, evidenceIds, privacy: "private", status: "on-device" }
      );
      if (!normalized.text) {
        return normalizeResult({ ...normalized, status: "unavailable", reasons: ["The on-device model returned no text."] });
      }
      return normalized;
    } catch (error) {
      return normalizeResult({
        status: "unavailable", modelId: ON_DEVICE_MODEL, promptVersion, evidenceIds,
        privacy: "private", reasons: [safeError(error)]
      });
    }
  }

  async function summarizePublic(documents, requestOptions = {}) {
    const list = Array.isArray(documents) ? documents : [documents];
    const promptVersion = String(requestOptions.promptVersion || defaultPromptVersion);
    const evidenceIds = list.map((item) => String(item?.evidenceId || item?.id || "")).filter(Boolean);
    const fallback = requestOptions.deterministicSummarizer;
    const base = {
      promptVersion, evidenceIds,
      confidence: requestOptions.confidence,
      missingEvidence: requestOptions.missingEvidence || [],
      staleEvidence: requestOptions.staleEvidence || [],
      privacy: "public",
      generatedAt: requestOptions.generatedAt || new Date().toISOString()
    };

    try {
      assertPublicEvidence(list, { requireUrls: true });
    } catch (error) {
      return normalizeResult({
        ...base, text: "", status: "refused", modelId: DETERMINISTIC_MODEL,
        reasons: [safeError(error)]
      });
    }

    const provider = resolveHostedProvider(env);
    if (provider && fetchImpl) {
      try {
        const hostedResult = await callHosted({ ...provider, fetch: fetchImpl }, list, {
          ...requestOptions,
          systemPrompt: requestOptions.systemPrompt || ""
        });
        return normalizeResult({ ...hostedResult, ...base, text: hostedResult.text, status: hostedResult.status });
      } catch (error) {
        if (typeof fallback !== "function") {
          return normalizeResult({
            ...base, text: "", status: "unavailable", modelId: DETERMINISTIC_MODEL,
            reasons: [safeError(error, provider.key)]
          });
        }
        const fallbackResult = await fallback(list, { ...requestOptions, hostedFailure: safeError(error, provider.key) });
        return normalizeResult({
          ...base, ...fallbackResult, status: fallbackResult?.status || "evidence-only",
          modelId: fallbackResult?.modelId || DETERMINISTIC_MODEL,
          reasons: [safeError(error, provider.key)]
        });
      }
    }

    if (typeof fallback === "function") {
      const fallbackResult = await fallback(list, requestOptions);
      return normalizeResult({
        ...base, ...fallbackResult, status: fallbackResult?.status || "evidence-only",
        modelId: fallbackResult?.modelId || DETERMINISTIC_MODEL
      });
    }

    return normalizeResult({
      ...base, text: "", status: "unavailable", modelId: DETERMINISTIC_MODEL,
      reasons: ["Hosted public inference is not configured and no deterministic summarizer was supplied."]
    });
  }

  return {
    protocolVersion: PROTOCOL_VERSION,
    answerPrivate,
    summarizePublic,
    providerStatus: () => providerStatus(env)
  };
}

module.exports = {
  PROTOCOL_VERSION,
  ON_DEVICE_MODEL,
  DETERMINISTIC_MODEL,
  HOSTED_PROVIDERS,
  MAX_PUBLIC_DOCUMENTS,
  createAIAdapter,
  assertPublicEvidence,
  assertNoAdvice,
  findAdvice,
  validateCitedText,
  citationMarkers,
  splitSentences,
  sanitizePublicEvidence,
  sanitizeForHosted,
  redactPII,
  sanitizeText,
  isPrivateEvidence,
  isHttpsUrl,
  resolveHostedProvider,
  providerStatus,
  hostedEnabled,
  sha256,
  stableStringify,
  numberOrNull
};
