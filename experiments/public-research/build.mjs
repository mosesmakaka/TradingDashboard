/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : experiments/public-research/build.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const source = "https://ziidi-central-intelligence.moseskax.workers.dev/v1/status";
const statusValues = ["available", "retained", "degraded", "unavailable"];
const collectionValues = ["current", "partial", "delayed", "awaiting-first-edition"];
const quoteValues = ["saved", "retained", "archive-unavailable", "provider-unconfigured", "provider-unavailable"];

function allowed(value, values) {
  return values.includes(value) ? value : "unknown";
}

function timestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function projectStatus(input, { sample = false, now = new Date() } = {}) {
  const checkedAt = timestamp(input?.checkedAt);
  if (!checkedAt || !statusValues.includes(input.status)) {
    throw new Error("Central Intelligence has no usable dated status to mirror.");
  }
  const quoteDate = input.quotes?.quoteDate;
  return {
    version: 1,
    sample,
    source: sample ? null : source,
    publishedAt: now.toISOString(),
    checkedAt,
    status: input.status,
    quotes: {
      date: typeof quoteDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(quoteDate) ? quoteDate : null,
      status: allowed(input.quotes?.status, quoteValues),
      comparableSymbols: count(input.quotes?.comparableSymbols)
    },
    collection: {
      state: allowed(input.collection?.state, collectionValues),
      lastCompleteFullAt: timestamp(input.collection?.lastCompleteFullAt)
    }
  };
}

async function fetchStatus() {
  const response = await fetch(source, {
    redirect: "error", credentials: "omit", signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("Central Intelligence did not return JSON status (" + response.status + ").");
  }
  return response.json();
}

async function build(output, sample) {
  const input = sample ? {
    checkedAt: "2026-01-01T10:00:00Z",
    status: "available",
    quotes: { status: "saved", quoteDate: "2026-01-01", comparableSymbols: 8 },
    collection: { state: "current", lastCompleteFullAt: "2026-01-01T10:00:00Z" }
  } : await fetchStatus();
  const snapshot = projectStatus(input, { sample });
  // Require a new directory so prior files cannot enter the publish bundle.
  await mkdir(output);
  await writeFile(join(output, "status.json"), JSON.stringify(snapshot, null, 2) + "\n");
  await writeFile(join(output, "_headers"), [
    "/status.json",
    "  Cache-Control: public, max-age=60",
    "  Access-Control-Allow-Origin: *",
    "  X-Content-Type-Options: nosniff",
    ""
  ].join("\n"));
  console.log("Prepared " + (sample ? "a synthetic sample" : "a public status snapshot") + " in " + output);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, flag, ...rest] = process.argv.slice(2);
  if (!output || output.startsWith("-") || (flag !== undefined && flag !== "--sample") || rest.length) {
    throw new Error("Usage: node experiments/public-research/build.mjs NEW_OUTPUT_DIRECTORY [--sample]");
  }
  await build(output, flag === "--sample");
}
