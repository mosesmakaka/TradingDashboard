/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/live-pipeline.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

// Live pipeline: scheduled refresh coordination, incremental updates, staleness
// detection and "live" status propagation for Central Intelligence insights.
//
// It does not perform network fetches itself. It coordinates staleness
// thresholds, marks insights live/fresh/stale, and exposes refresh-on-demand
// readiness. All private portfolio reasoning stays on device; this module works
// on public document metadata only.

const { freshnessStates, stalenessThresholdDays, thresholdFor } = require("./insight-catalog.js");
const { freshnessFor } = require("./accuracy-engine.js");

const refreshStatuses = Object.freeze(["scheduled", "due", "overdue", "fresh", "failed"]);

function defaultNow() {
  return Date.now();
}

// refreshReadiness evaluates each source's newest document against its
// staleness threshold and returns whether a refresh is due or overdue.
function refreshReadiness(sources, now) {
  const nowMs = typeof now === "number" ? now : defaultNow();
  const results = [];
  for (const source of sources) {
    const newestMs = source.newestPublishedAt && Date.parse(source.newestPublishedAt)
      ? Date.parse(source.newestPublishedAt)
      : null;
    const thresholdDays = typeof source.thresholdDays === "number"
      ? source.thresholdDays
      : thresholdFor(source.sourceKey || source.key || "default");
    let status = "fresh";
    let ageDays = null;
    if (newestMs === null) {
      status = source.status === "failed" ? "failed" : "scheduled";
    } else {
      ageDays = Math.max(0, (nowMs - newestMs) / (1000 * 60 * 60 * 24));
      if (ageDays > thresholdDays * 2) status = "overdue";
      else if (ageDays > thresholdDays) status = "due";
      else status = "fresh";
    }
    results.push({
      sourceKey: source.sourceKey || source.key || "default",
      sourceName: source.name || source.sourceKey || "default",
      newestPublishedAt: source.newestPublishedAt || null,
      ageDays: ageDays === null ? null : Math.round(ageDays * 100) / 100,
      thresholdDays,
      status,
      refreshUrl: source.sourceUrl || null
    });
  }
  return results;
}

// propagateLiveStatus stamps each insight with a freshness state derived from
// its newest evidence document and any explicit staleEvidence.
function propagateLiveStatus(insights, now) {
  const nowMs = typeof now === "number" ? now : defaultNow();
  return insights.map((insight) => {
    const copied = { ...insight };
    const states = [];
    let newestAgeDays = null;

    const documents = Array.isArray(insight.evidenceChain) ? insight.evidenceChain : [];
    for (const doc of documents) {
      const f = freshnessFor({ publishedAt: doc.publishedAt || doc.published_at, sourceKey: doc.sourceKey || doc.source_key }, nowMs);
      if (f.state) states.push(f.state);
      if (f.ageDays !== null && (newestAgeDays === null || f.ageDays > newestAgeDays)) {
        newestAgeDays = f.ageDays;
      }
    }

    const staleFlagged = Array.isArray(insight.staleEvidence) && insight.staleEvidence.length > 0;
    const missingFlagged = Array.isArray(insight.missingEvidence) && insight.missingEvidence.length > 0;

    let state = "unknown";
    if (missingFlagged) state = "unknown";
    else if (staleFlagged || states.includes("stale")) state = "stale";
    else if (states.includes("live")) state = "live";
    else if (states.includes("fresh")) state = "fresh";
    else if (states.length === 0) state = "unknown";

    copied.freshness = state;
    copied.newestEvidenceAgeDays = newestAgeDays === null ? null : Math.round(newestAgeDays * 100) / 100;
    copied.live = state === "live";
    copied.stale = state === "stale";
    return copied;
  });
}

// incrementalDiff compares a previous insight set with a newly computed one and
// returns which insights are added, changed or unchanged, so the UI can refresh
// only what moved.
function incrementalDiff(previous, current) {
  const prevById = new Map();
  for (const insight of previous) prevById.set(insight.id, insight);
  const added = [];
  const changed = [];
  const unchanged = [];
  const removedIds = [];
  const currentIds = new Set();
  for (const insight of current) {
    currentIds.add(insight.id);
    const prior = prevById.get(insight.id);
    if (!prior) {
      added.push(insight);
    } else if (JSON.stringify(prior) !== JSON.stringify(insight)) {
      changed.push({ before: prior, after: insight });
    } else {
      unchanged.push(insight);
    }
  }
  for (const id of prevById.keys()) {
    if (!currentIds.has(id)) removedIds.push(id);
  }
  return { added, changed, unchanged, removedIds };
}

module.exports = {
  refreshStatuses,
  defaultNow,
  refreshReadiness,
  propagateLiveStatus,
  incrementalDiff
};
