/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mocks/mock-ai.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
/**
 * Agent 5 shared TEST scaffolding — NOT a production AI adapter and NOT a
 * published `AIAdapter` protocol. The repo does not ship a vendor-neutral
 * `AIAdapter`; current model access is `env.AI.run(...)` in
 * central-intelligence/team.mjs and the account `/api/insights` route, gated
 * off by default (`CENTRAL_AI_ENABLED = "0"`, `workers_ai_free_plan`).
 * See docs/INTERFACES.md (Agent 5 verification).
 *
 * This mock is:
 *   - deterministic; no network; no API keys; no provider SDKs; no billing
 *   - vendor-agnostic in shape: it mimics the observed `AI.run(modelId, request)`
 *     seam and emits repo-compatible output validated like `validateBrief`
 *   - conservative: no trade advice, no predictions, no urgency cues; it never
 *     invents numbers, dates, sources or citations; unknown sourceIds are dropped
 *   - evidence-bound: every emitted point cites evidence ids that were supplied
 *
 * Prompt versioning: this mock stamps PROMPT_VERSION; the real repo currently
 * embeds prompts inline in team.mjs without versioning (finding for Agent 3).
 */

const PROMPT_VERSION = "agent5-mock-v1";

function fail(message) {
  throw new Error("mock-ai: " + message);
}

/**
 * Mimic the observed `env.AI.run(modelId, request)` seam.
 * Returns `{ response }` (Cloudflare Workers AI style); `response` is a JSON string.
 */
async function run(modelId, request) {
  const req = request || {};
  const messages = Array.isArray(req.messages) ? req.messages : [];
  // Deterministic: no model call. Echo a conservative, evidence-only structure.
  return {
    response: JSON.stringify({
      note: "mock-ai deterministic response; no model inference occurred",
      modelId: typeof modelId === "string" ? modelId : "mock",
      promptVersion: PROMPT_VERSION,
      messageCount: messages.length
    })
  };
}

/** Extract text like team.mjs `extractText`. */
function extractText(response) {
  if (!response || typeof response !== "object") return "";
  return response.response ??
    (response.choices && response.choices[0] && response.choices[0].message && response.choices[0].message.content) ??
    (Array.isArray(response.output)
      ? response.output.filter((item) => item.type === "message")
        .flatMap((item) => item.content || [])
        .filter((part) => part.type === "output_text")
        .map((part) => part.text).join("")
      : "") ?? "";
}

/**
 * Validate a briefing exactly like central-intelligence/team.mjs `validateBrief`:
 * points array length 1..4; text non-empty string <= 350 chars; sourceIds
 * non-empty array of integer ids (max 3) that resolve to supplied evidence ids.
 * Returns null when invalid (caller falls back to evidence-only output).
 */
function validateBriefing(value, evidence) {
  if (!value || !Array.isArray(value.points) || !value.points.length || value.points.length > 4) return null;
  const byID = new Map((evidence || []).map((item) => [item.id, item]));
  const points = [];
  for (const point of value.points) {
    if (!point || typeof point.text !== "string" || !point.text.trim() || point.text.length > 350 ||
        !Array.isArray(point.sourceIds) || !point.sourceIds.length || point.sourceIds.length > 3 ||
        point.sourceIds.some((id) => !Number.isInteger(id) || !byID.has(id))) return null;
    points.push({
      text: point.text.trim(),
      sourceIds: [...new Set(point.sourceIds)],
      citations: [...new Set(point.sourceIds)].map((id) => byID.get(id))
    });
  }
  return points;
}

/**
 * Deterministic evidence-only summarization. Never invents facts; points quote
 * supplied evidence text only; citations reference supplied evidence ids.
 * Output shape mirrors team.mjs `deterministicTeamBrief` (BriefingResult analog)
 * plus my shared-fixture aliases. Status is "evidence-only" or "unavailable".
 */
async function summarize(evidence, options) {
  const opts = options || {};
  const items = Array.isArray(evidence) ? evidence : [];
  const generatedAt = typeof opts.generatedAt === "string" ? opts.generatedAt : "1970-01-01T00:00:00Z";
  const valid = items.filter((item) => item && typeof item.headline === "string" && item.headline.trim());
  // Mirror team.mjs answerWithTeam: evidence is re-identified with integer ids (id: index + 1).
  const numbered = valid.slice(0, 4).map((item, index) => ({ ...item, id: index + 1 }));
  const points = numbered.map((item) => ({
    text: item.headline.trim().slice(0, 350),
    sourceIds: [item.id],
    citations: [item]
  }));
  return {
    status: valid.length ? "evidence-only" : "unavailable",
    generatedAt,
    promptVersion: PROMPT_VERSION,
    provider: "mock-ai",
    thesis: null, // never fabricated
    transmission: null,
    counterpoint: null,
    nextCheck: null,
    points
  };
}

function createMockAI() {
  return { run, extractText, validateBriefing, summarize, promptVersion: PROMPT_VERSION };
}

module.exports = { createMockAI, run, extractText, validateBriefing, summarize, PROMPT_VERSION };
