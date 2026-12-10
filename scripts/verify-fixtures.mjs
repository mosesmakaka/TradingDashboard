#!/usr/bin/env node
/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/verify-fixtures.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
// Agent 5 verification scaffolding (additive). Validates JSON fixtures,
// cross-agent field consistency, no-private-data rules, and zero-billing
// invariants. Exit non-zero on any failure. No network, no provider SDKs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturesDir = path.join(root, "test", "fixtures");

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
}

// ---- 1. every JSON fixture parses and is an object ----
const fixtureFiles = fs.existsSync(fixturesDir)
  ? fs.readdirSync(fixturesDir).filter((name) => name.endsWith(".json")).sort()
  : [];
check(fixtureFiles.length > 0, "no JSON fixtures found in test/fixtures");

const parsed = {};
for (const name of fixtureFiles) {
  const full = path.join(fixturesDir, name);
  try {
    const value = JSON.parse(fs.readFileSync(full, "utf8"));
    check(value && typeof value === "object" && !Array.isArray(value), `${name}: top-level must be an object`);
    parsed[name] = value;
  } catch (error) {
    failures.push(`${name}: invalid JSON — ${error.message}`);
  }
}

// ---- 2. no private data in fixtures ----
const PRIVATE_PATTERNS = [
  [/sk-[A-Za-z0-9]{8,}/, "API-key-looking token"],
  [/\bBearer\s+[A-Za-z0-9._-]{8,}/, "bearer token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key material"],
  [/\b\+?2547\d{8}\b/, "Kenyan phone number"],
  [/\b07\d{8}\b/, "Kenyan phone number"],
  [/[A-Za-z0-9._%+-]+@(?!example\.invalid\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, "non-example email address"],
  [/PRIVATE-PLAINTEXT-MARKER/, "private plaintext marker"],
  [/"(?:keyMaterial|encryptionKey|privateKey|secretKey|masterKey|apiKey|api_key|password)"\s*:\s*"[^"]+"/i, "key/secret field with value"]
];
for (const name of fixtureFiles) {
  const text = fs.readFileSync(path.join(fixturesDir, name), "utf8");
  for (const [pattern, label] of PRIVATE_PATTERNS) {
    check(!pattern.test(text), `${name}: contains ${label}`);
  }
}

// ---- 3. shared cross-agent consistency (documentId <-> evidenceId, statuses) ----
const doc = parsed["document-metadata.json"];
if (doc) {
  const id = doc.id ?? doc.documentId;
  check(typeof id === "string" && id.length > 0, "document-metadata: id/documentId required");
  check(doc.id === doc.documentId, "document-metadata: id and documentId must match");
  check(doc.status === "sample", "document-metadata: synthetic fixture must be status 'sample'");
  for (const key of ["sourceKey", "ticker", "issuer", "title", "type", "publishedAt", "periodFrom", "periodTo", "currency", "unit", "denominator", "status", "sourceUrl", "citation"]) {
    check(doc[key] !== undefined && doc[key] !== null && doc[key] !== "", `document-metadata: missing '${key}'`);
  }
  check(Array.isArray(doc.facts) && doc.facts.length > 0, "document-metadata: facts required");
  for (const fact of doc.facts || []) {
    for (const key of ["metric", "value", "unit", "denominator", "periodFrom", "periodTo", "status", "citation"]) {
      check(fact[key] !== undefined && fact[key] !== null && fact[key] !== "", `document-metadata fact '${fact.metric}': missing '${key}'`);
    }
    check(typeof fact.value === "number" && Number.isFinite(fact.value), `fact '${fact.metric}': value must be finite number`);
  }
  const docId = id;

  const evidence = parsed["evidence-bundle.json"];
  if (evidence) {
    check(evidence.documentId === docId, "evidence-bundle: documentId must match document id");
    check(Array.isArray(evidence.documentIds) && evidence.documentIds.includes(docId), "evidence-bundle: documentIds must include document id");
    check(Array.isArray(evidence.evidence) && evidence.evidence.length > 0, "evidence-bundle: evidence required");
    for (const item of evidence.evidence || []) {
      check(item.documentId === docId, "evidence item: documentId must match document id");
      check(item.evidenceId === item.documentId, "evidence item: evidenceId must match documentId");
    }
    for (const citation of evidence.citations || []) {
      check(citation.documentId === docId && citation.evidenceId === citation.documentId, "citation: evidenceId must match documentId");
    }
  }

  const briefing = parsed["briefing-result.json"];
  if (briefing) {
    check(briefing.status === "sample", "briefing-result: synthetic fixture must be status 'sample'");
    check(typeof briefing.scope === "string" && briefing.scope.length > 0, "briefing-result: scope required");
    check(typeof briefing.asOf === "string" && /^\d{4}-\d{2}-\d{2}/.test(briefing.asOf), "briefing-result: asOf date required");
    check(Array.isArray(briefing.items) && briefing.items.length > 0, "briefing-result: items required");
    check(Array.isArray(briefing.documentIds) && briefing.documentIds.includes(docId), "briefing-result: documentIds must include document id");
    check(Array.isArray(briefing.evidenceIds) && briefing.evidenceIds.includes(docId), "briefing-result: evidenceIds must match document id");
    for (const item of briefing.items || []) {
      check(Array.isArray(item.documentIds) && item.documentIds.includes(docId), "briefing item: documentIds must reference document id");
      check(!/\b(buy|sell|hold|target price|will rise|will fall|guaranteed|urgent)\b/i.test(JSON.stringify(item)), "briefing item: no trade advice/predictions/urgency");
    }
  }
}

// ---- 4. zero-billing audit: no paid infrastructure drift ----
function readIfExists(rel) {
  const full = path.join(root, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
}
const wranglerTomls = ["wrangler.toml", "central-intelligence/wrangler.toml"].map(readIfExists);
for (const toml of wranglerTomls) {
  check(!toml.includes("r2_buckets"), "zero-billing: r2_buckets must not be configured");
  check(!toml.toLowerCase().includes("vectorize"), "zero-billing: Vectorize must not be configured");
  check(!/CENTRAL_AI_ENABLED\s*=\s*"1"/.test(toml), "zero-billing: CENTRAL_AI_ENABLED must not be \"1\"");
  check(!/workers_ai_free_plan/.test(toml), "zero-billing: workers_ai_free_plan must not be committed enabled");
}
const committedSql = [];
const standaloneSchema = path.join(root, "central-intelligence", "schema.sql");
if (fs.existsSync(standaloneSchema)) committedSql.push(fs.readFileSync(standaloneSchema, "utf8"));
const migrationsDirs = [path.join(root, "migrations"), path.join(root, "central-intelligence", "migrations")];
function collectSql(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectSql(full);
    else if (entry.name.endsWith(".sql")) committedSql.push(fs.readFileSync(full, "utf8"));
  }
}
for (const dir of migrationsDirs) collectSql(dir);
for (const sql of committedSql) {
  check(!/workers_ai_free_plan'?,\s*'enabled'/i.test(sql), "zero-billing: workers_ai_free_plan must not be committed enabled");
}
// no paid provider SDKs pulled into package manifests
const pkg = JSON.parse(readIfExists("package.json") || "{}");
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
for (const name of Object.keys(deps)) {
  check(!/^(@cloudflare\/ai|openai|@anthropic-ai|@google\/generative-ai|cohere-ai|replicate|@pinecone-database|qdrant|@qdrant|@supabase|pgvector|weaviate|chromadb|@xenova\/transformers)/i.test(name), `zero-billing: paid/vector provider SDK '${name}' must not be added`);
}

// ---- 5. required shared scaffolding exists (deliverables, additive) ----
for (const rel of [
  "docs/INTERFACES.md",
  "test/mocks/mock-storage.js",
  "test/mocks/mock-ai.js",
  "test/mocks/mock-vector.js",
  "scripts/verify-interfaces.sh",
  "scripts/run-integration-smoke.sh"
]) {
  check(fs.existsSync(path.join(root, rel)), `missing required scaffolding: ${rel}`);
}

if (failures.length) {
  console.error("FIXTURE/INTERFACE VERIFICATION FAILED:");
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}
console.log(`verify-fixtures: OK (${fixtureFiles.length} JSON fixture(s): ${fixtureFiles.join(", ")}; no private data; zero-billing checks passed)`);
