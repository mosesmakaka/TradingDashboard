/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : worker.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { syncResearchAlerts } from "./scripts/research-notifications.mjs";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from "@simplewebauthn/server";
import { portfolioEvidence, generateAnswer } from "./scripts/portfolio-assistant.mjs";
import { mobileAuth } from "./scripts/mobile-auth.mjs";
import * as monitor from "./scripts/order-monitor.mjs";
import { pruneExpiredEmailLimits } from "./scripts/email-quota-cleanup.mjs";
import ledger from "./scripts/performance-ledger.js";
import research from "./scripts/research/index.js";
import marketData from "./scripts/market-data.js";
import mpesaImport from "./scripts/mpesa-import.js";
import { collectIntelligence, readIntelligence } from "./scripts/issuer-intelligence.mjs";
import documentDesk from "./scripts/document-desk.js";
import researchShell from "./scripts/research-shell.js";
import documentStorageModule from "./scripts/document-storage.js";
const { createDocumentStorage, handlePrivateDocuments, DEFAULT_NAMESPACE } = documentStorageModule;

const SESSION_TTL = 12 * 60 * 60 * 1000;
const CHALLENGE_TTL = 5 * 60 * 1000;
const MAX_PENDING_ACCOUNT_LOGIN_CHALLENGES = 100;
const MAX_PENDING_ACCOUNT_REGISTRATION_CHALLENGES = 100;
const MAX_PENDING_DISCOVERABLE_CHALLENGES = 100;
const INVITE_TTL = 24 * 60 * 60 * 1000;
const MAX_PASSKEYS = 2;
const MAX_BODY_SIZE = 200 * 1024;
const MAX_STATEMENT_BODY_SIZE = 256 * 1024;
const MAX_PRIVATE_DOCUMENT_BYTES = 2 * 1024 * 1024;
const OWNER_ID = "legacy-owner";
const PUBLIC_PWA_ASSETS = new Set([
  "/manifest.webmanifest", "/offline.html", "/css/offline.css", "/css/design-tokens.css", "/css/product-shell.css", "/css/auth-redesign.css", "/icons/ziidi-mark.svg",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png"
]);
let bootstrapPromise;

let documentStoragePromise;

async function getDocumentStorage(env) {
  const backend = env.DOCUMENT_STORAGE_BACKEND || (env.DOCUMENTS_KV ? "kv" : null);
  if (!backend || backend === "memory") {
    throw Object.assign(new Error("Durable private document storage is not configured."), { status: 503 });
  }
  if (!documentStoragePromise) {
    documentStoragePromise = createDocumentStorage({
      backend,
      namespace: DEFAULT_NAMESPACE,
      KV: env.DOCUMENTS_KV,
      bucket: env.STORAGE_BUCKET,
      accessKeyId: env.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      region: env.STORAGE_REGION
    }).catch((error) => {
      documentStoragePromise = undefined;
      throw error;
    });
  }
  return documentStoragePromise;
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...headers
    }
  });
}

function secureHeaders(request, headers = {}) {
  const output = new Headers(headers);
  output.set("x-content-type-options", "nosniff");
  output.set("x-frame-options", "DENY");
  output.set("referrer-policy", "no-referrer");
  output.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  output.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  output.set("cache-control", "no-store");
  if (new URL(request.url).protocol === "https:") { output.set("strict-transport-security", "max-age=31536000; includeSubDomains"); }
  return output;
}

function withSecurityHeaders(request, response) {
  const headers = secureHeaders(request, response.headers);
  return new Response(request.method === "HEAD" ? null : response.body, { status: response.status, statusText: response.statusText, headers });
}

function cookieValue(request, name) {
  const cookies = request.headers.get("cookie") || "";
  const entry = cookies.split(";").map((value) => value.trim()).find((value) => value.startsWith(name + "="));
  return entry ? entry.slice(name.length + 1) : "";
}

function cookieName(request) {
  return new URL(request.url).protocol === "https:" ? "__Host-admin_session" : "admin_session";
}

function makeCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  return cookieName(request) + "=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge + (secure ? "; Secure" : "");
}

async function digest(value) {
  const bytes = new TextEncoder().encode(String(value || ""));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function constantTimeEqual(a, b) {
  let result = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) { result |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); }
  return result === 0;
}

async function bodyJson(request, limit = MAX_BODY_SIZE) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > limit) { throw Object.assign(new Error("Request is too large."), { status: 413 }); }
  const reader = request.body && request.body.getReader();
  if (!reader) { throw Object.assign(new Error("Send a valid JSON request."), { status: 400 }); }
  const chunks = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) { break; }
    size += part.value.byteLength;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw Object.assign(new Error("Request is too large."), { status: 413 });
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  chunks.forEach((chunk) => { bytes.set(chunk, offset); offset += chunk.byteLength; });
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch (_) { throw Object.assign(new Error("Send a valid JSON request."), { status: 400 }); }
}

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !!origin && origin === new URL(request.url).origin;
}

function db(env, sql, ...values) {
  return env.DB.prepare(sql).bind(...values);
}

function documentStoragePrivateBase() {
  return "/api/v1/private/documents";
}

// Only enable this binding on a deployment whose Workers Free plan has been confirmed.
async function aiEnabled(env) {
  if (!env.AI) { return false; }
  const setting = await db(env, "SELECT value FROM app_meta WHERE key = ?", "workers_ai_free_plan").first();
  return setting?.value === "enabled";
}

async function loadDocumentDesk(env, request) {
  let marker = await db(env, "SELECT value FROM app_meta WHERE key = ?", documentDesk.seedKey).first();
  if (!marker) {
    const asset = await env.ASSETS.fetch(new Request(new URL("/data/document-desk.json", request.url)));
    if (!asset.ok) { throw new Error("Could not load the initial document desk fixture."); }
    const fixture = JSON.parse(await asset.text());
    const run = (sql, ...values) => db(env, sql, ...values).run();
    await documentDesk.persist(run, fixture);
    marker = await db(env, "SELECT value FROM app_meta WHERE key = ?", documentDesk.seedKey).first();
  }
  const [sources, documents, facts, briefings] = await Promise.all([
    db(env, "SELECT key, name, url, authority, license_status, status FROM document_sources").all(),
    db(env, "SELECT id, source_key, body_json FROM investor_documents ORDER BY published_at DESC").all(),
    db(env, "SELECT document_id, metric, value, unit, period_from, period_to, status, citation FROM document_facts").all(),
    db(env, "SELECT body_json FROM document_briefings ORDER BY as_of DESC").all()
  ]);
  return documentDesk.fromRows({
    rows: {
      sources: sources.results || [], documents: documents.results || [],
      facts: facts.results || [], briefings: briefings.results || []
    },
    meta: JSON.parse(marker.value)
  });
}

async function seedData(env, request) {
  const names = ["portfolio", "prices"];
  for (const name of names) {
    const asset = await env.ASSETS.fetch(new Request(new URL("/data/" + name + ".json", request.url)));
    if (!asset.ok) { throw new Error("Could not load the initial " + name + " data asset."); }
    const text = await asset.text();
    JSON.parse(text);
    // Bundled fixtures initialize new rows only. A release must never overwrite a live ledger.
    await db(env, "INSERT OR IGNORE INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)", OWNER_ID, name, text).run();
  }
}

async function ensureData(env, request) {
  if (!bootstrapPromise) {
    bootstrapPromise = seedData(env, request).catch((error) => {
      bootstrapPromise = undefined;
      throw error;
    });
  }
  await bootstrapPromise;
}

async function ensureUserData(env, request, userId) {
  if (userId === OWNER_ID) {
    await ensureData(env, request);
    return;
  }
  const existing = await db(env, "SELECT key FROM user_dashboard_data WHERE user_id = ?", userId).all();
  const keys = new Set((existing.results || []).map((row) => row.key));
  if (!keys.has("portfolio")) {
    const emptyPortfolio = {
      account: { name: "My portfolio", exchange: "Nairobi Securities Exchange (NSE)", currency: "KES", cash: 0 },
      assumptions: {
        exitFeePct: 1.6, withholdingTaxPct: 5, scenarioMonths: 6, includeDividends: true,
        shocks: { bear: {}, base: {}, bull: {} }
      },
      trades: [], unfilledOrders: [], unreconciled: [], openItems: [], appSnapshots: [],
      orderBook: { ticker: "", capturedAt: "", last: 0, bids: [], offers: [] }
    };
    await db(env, "INSERT OR IGNORE INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)",
      userId, "portfolio", JSON.stringify(emptyPortfolio)).run();
  }
  if (!keys.has("prices")) {
    const asset = await env.ASSETS.fetch(new Request(new URL("/data/prices.json", request.url)));
    if (!asset.ok) { throw new Error("Could not load the initial prices data asset."); }
    const prices = JSON.parse(await asset.text());
    prices.watch = {};
    prices.snapshots = [{ date: new Date().toISOString().slice(0, 10), label: "No account prices yet", source: "Shared market reference data", quotes: {} }];
    await db(env, "INSERT OR IGNORE INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)",
      userId, "prices", JSON.stringify(prices)).run();
  }
}

async function getData(env, userId, key) {
  if (key === "portfolio") { return (await getPortfolioRecord(env, userId)).portfolio; }
  const row = await db(env, "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?", userId, key).first();
  if (!row) { throw new Error("The private " + key + " data is not initialized."); }
  return JSON.parse(row.value);
}

async function getPortfolioRecord(env, userId) {
  const row = await db(env, "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?", userId, "portfolio").first();
  if (!row) { throw new Error("The private portfolio data is not initialized."); }
  const portfolio = JSON.parse(row.value);
  if (mpesaImport.ensureImportGenerations(portfolio)) {
    await savePortfolio(env, userId, row.value, portfolio);
    return { raw: JSON.stringify(portfolio), portfolio };
  }
  return { raw: row.value, portfolio };
}

async function savePortfolio(env, userId, previous, portfolio) {
  const result = await db(env,
    "UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = ? AND value = ?",
    JSON.stringify(portfolio), userId, "portfolio", previous).run();
  if (!result.meta || result.meta.changes !== 1) {
    throw Object.assign(new Error("Portfolio data changed during this request. Reload the dashboard and try again."), { status: 409 });
  }
}

async function session(env, request) {
  const id = cookieValue(request, cookieName(request));
  if (!id) { return null; }
  const hash = await digest(id);
  const found = await db(env, "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)", hash).first();
  if (!found) { return null; }
  if (found.expires_at <= Date.now()) {
    await db(env, "DELETE FROM sessions WHERE token_hash = ?", hash).run();
    return null;
  }
  return { id, userId: found.user_id, credentialId: found.credential_id };
}

async function createSession(env, request, userId, credentialId, ttl = SESSION_TTL) {
  const id = token();
  const inserted = await db(env, `INSERT INTO sessions (token_hash, credential_id, expires_at, user_id)
    SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ? AND status = 'active')
      AND EXISTS (SELECT 1 FROM credentials WHERE id = ? AND user_id = ?) RETURNING token_hash`,
  await digest(id), credentialId, Date.now() + ttl, userId, userId, credentialId, userId).first();
  return inserted ? makeCookie(request, id, Math.floor(ttl / 1000)) : null;
}

function loginRedirect() {
  return new Response(null, { status: 303, headers: { location: "/login", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

async function requireSession(env, request) {
  const current = await session(env, request);
  if (current) { return current; }
  return null;
}

async function makeChallenge(env, request, options, kind, purpose, inviteHash = "", userId = OWNER_ID) {
  const id = token();
  const url = new URL(request.url);
  await db(env, "DELETE FROM challenges WHERE expires_at <= ?", Date.now()).run();
  if (purpose === "login") {
    const now = Date.now();
    const inserted = await db(env, `INSERT INTO challenges (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM challenges WHERE user_id = ? AND purpose = 'login' AND expires_at > ?) < ?
      RETURNING id`, id, kind, options.challenge, now + CHALLENGE_TTL, url.origin, url.hostname, purpose, inviteHash,
      userId, userId, now, MAX_PENDING_ACCOUNT_LOGIN_CHALLENGES).first();
    return inserted ? id : null;
  }
  if (kind === "registration") {
    const now = Date.now();
    const inserted = await db(env, `INSERT INTO challenges (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM challenges WHERE user_id = ? AND kind = 'registration' AND expires_at > ?) < ?
      RETURNING id`, id, kind, options.challenge, now + CHALLENGE_TTL, url.origin, url.hostname, purpose, inviteHash,
      userId, userId, now, MAX_PENDING_ACCOUNT_REGISTRATION_CHALLENGES).first();
    return inserted ? id : null;
  }
  if (purpose === "discover") {
    const now = Date.now();
    const inserted = await db(env, `INSERT INTO challenges (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM challenges WHERE purpose = 'discover' AND expires_at > ?) < ?
      RETURNING id`, id, kind, options.challenge, now + CHALLENGE_TTL, url.origin, url.hostname, purpose, inviteHash,
      userId, now, MAX_PENDING_DISCOVERABLE_CHALLENGES).first();
    return inserted ? id : null;
  }
  await db(env, "INSERT INTO challenges (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, kind, options.challenge, Date.now() + CHALLENGE_TTL, url.origin, url.hostname, purpose, inviteHash, userId).run();
  return id;
}

async function consumeChallenge(env, id, kind, request) {
  if (typeof id !== "string") { return null; }
  const attempt = await db(env, "DELETE FROM challenges WHERE id = ? AND kind = ? AND expires_at > ? RETURNING *", id, kind, Date.now()).first();
  if (!attempt || attempt.origin !== new URL(request.url).origin) { return null; }
  return attempt;
}

async function deliverEmail(env, message) {
  if (env.EMAIL_DELIVERY && typeof env.EMAIL_DELIVERY.fetch === "function") {
    const response = await env.EMAIL_DELIVERY.fetch(new Request("https://email-delivery/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message)
    }));
    if (!response.ok) {
      console.error("Email delivery service returned status", response.status);
      throw Object.assign(new Error("The email could not be sent. Try again later."), { status: 502 });
    }
    return;
  }
  if (!env.EMAIL_DELIVERY_URL || !env.EMAIL_DELIVERY_TOKEN) {
    throw Object.assign(new Error("Email delivery is not configured for this site."), { status: 503 });
  }
  const response = await fetch(env.EMAIL_DELIVERY_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + env.EMAIL_DELIVERY_TOKEN },
    body: JSON.stringify(message)
  });
  if (!response.ok) {
    console.error("Email delivery service returned status", response.status);
    throw Object.assign(new Error("The email could not be sent. Try again later."), { status: 502 });
  }
}

function hasEmailDelivery(env) {
  return !!(env.EMAIL_DELIVERY && typeof env.EMAIL_DELIVERY.fetch === "function")
    || !!(env.EMAIL_DELIVERY_URL && env.EMAIL_DELIVERY_TOKEN);
}

async function consumeEmailQuota(env, action, subject, limit) {
  const now = Date.now();
  const row = await db(env, `INSERT INTO email_send_limits (action, subject_hash, window_started_at, attempts)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(action, subject_hash) DO UPDATE SET
      attempts = CASE WHEN email_send_limits.window_started_at <= ? THEN 1 ELSE email_send_limits.attempts + 1 END,
      window_started_at = CASE WHEN email_send_limits.window_started_at <= ? THEN excluded.window_started_at ELSE email_send_limits.window_started_at END
    RETURNING attempts`,
  action, await digest(subject), now, now - 60 * 60 * 1000, now - 60 * 60 * 1000).first();
  return row.attempts <= limit;
}

async function routeAuth(request, env, url) {
  const path = url.pathname;
  if (path.startsWith("/auth/mobile/")) return mobileAuth(request, env, url, { db, json, token, digest, session, bodyJson, createSession });
  const setupToken = env.AUTH_SETUP_TOKEN || "";
  if (path === "/auth/status" && (request.method === "GET" || request.method === "HEAD")) {
    const row = await db(env, "SELECT COUNT(*) AS total FROM credentials WHERE user_id = ?", OWNER_ID).first();
    return json(200, { hasCredentials: row.total > 0, emailAvailable: hasEmailDelivery(env), setupAvailable: !!setupToken && row.total === 0 });
  }
  const publicPostRoutes = [
    "/auth/login/options", "/auth/login/verify", "/auth/register/options", "/auth/register/verify", "/auth/logout",
    "/auth/signup", "/auth/signup/verify", "/auth/invites/accept", "/auth/recovery/request", "/auth/recovery/verify",
    "/auth/email/claim/verify"
  ];
  if (request.method === "POST" && !publicPostRoutes.includes(path) && path !== "/auth/invites" && path !== "/auth/invites/email"
    && path !== "/auth/credentials/revoke" && path !== "/auth/email/claim") {
    return json(404, { error: "Unknown authentication endpoint." });
  }
  if (request.method === "POST" && !sameOrigin(request)) { return json(403, { error: "Request origin not allowed." }); }
  if (path === "/auth/signup" && request.method === "POST") {
    const body = await bodyJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !displayName) {
      return json(400, { error: "Enter a valid email address and name." });
    }
    if (!hasEmailDelivery(env)) {
      return json(503, { error: "Email delivery is not configured for this site." });
    }
    const client = request.headers.get("cf-connecting-ip") || "unknown";
    if (!await consumeEmailQuota(env, "signup-email", email, 3)
      || !await consumeEmailQuota(env, "signup-ip", client, 20)) {
      return json(429, { error: "Too many email requests. Try again later." });
    }
    await db(env, "DELETE FROM email_tokens WHERE expires_at <= ?", Date.now()).run();
    let existing = await db(env, "SELECT id, status FROM users WHERE email = ?", email).first();
    if (existing && existing.status !== "pending") { return json(200, { ok: true }); }
    let userId = existing ? existing.id : token();
    let deleteNewUserOnMailFailure = !existing;
    const rawToken = token();
    const rawTokenHash = await digest(rawToken);
    const expires = Date.now() + INVITE_TTL;
    const insertVerificationToken = () => db(env, `INSERT INTO email_tokens
      (token_hash, purpose, user_id, email, display_name, expires_at, created_at)
      SELECT ?, 'verify', id, email, ?, ?, ? FROM users WHERE id = ? AND status = 'pending'`,
    rawTokenHash, displayName, expires, Date.now(), userId);
    if (existing) {
      await env.DB.batch([
        db(env, "DELETE FROM email_tokens WHERE user_id = ? AND purpose = 'verify'", userId),
        db(env, "UPDATE users SET display_name = ? WHERE id = ? AND status = 'pending'", displayName, userId),
        insertVerificationToken()
      ]);
    } else {
      try {
        await env.DB.batch([
          db(env, "INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
            userId, email, displayName, new Date().toISOString()),
          insertVerificationToken()
        ]);
      } catch (error) {
        const raced = await db(env, "SELECT id, status FROM users WHERE email = ?", email).first();
        if (!raced) { throw error; }
        if (raced.status !== "pending") { return json(200, { ok: true }); }
        existing = raced;
        userId = raced.id;
        deleteNewUserOnMailFailure = false;
        await env.DB.batch([
          db(env, "DELETE FROM email_tokens WHERE user_id = ? AND purpose = 'verify'", userId),
          db(env, "UPDATE users SET display_name = ? WHERE id = ? AND status = 'pending'", displayName, userId),
          insertVerificationToken()
        ]);
      }
    }
    const verification = await db(env, "SELECT token_hash FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'", rawTokenHash).first();
    if (!verification) { return json(200, { ok: true }); }
    try {
      const link = new URL("/login#verify=" + encodeURIComponent(rawToken), url.origin).toString();
      await deliverEmail(env, { to: email, subject: "Verify your Ziidi Assist account", text: "Verify your email and create a Ziidi Assist passkey: " + link });
    } catch {
      try {
        const cleanup = [db(env, "DELETE FROM email_tokens WHERE token_hash = ?", rawTokenHash)];
        if (deleteNewUserOnMailFailure) {
          cleanup.push(db(env, `DELETE FROM users WHERE id = ? AND status = 'pending'
            AND NOT EXISTS (SELECT 1 FROM email_tokens WHERE user_id = ? AND purpose = 'verify')`, userId, userId));
        }
        await env.DB.batch(cleanup);
      } catch {
        console.error("Signup verification cleanup failed after email delivery failure.");
      }
      console.error("Signup verification email delivery failed.");
    }
    return json(200, { ok: true });
  }
  if (path === "/auth/signup/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const tokenHash = await digest(body.token);
    const enrollmentToken = token();
    const enrollmentHash = await digest(enrollmentToken);
    const now = Date.now();
    const verifiedAt = new Date(now).toISOString();
    await env.DB.batch([
      db(env, `INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at)
        SELECT ?, 'enroll', users.id, users.email, ?, ?
        FROM users
        WHERE users.id = (SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'verify' AND expires_at > ?)
          AND users.status = 'pending'`,
      enrollmentHash, now + 15 * 60 * 1000, now, tokenHash, now),
      db(env, `UPDATE users SET status = 'active', email_verified_at = ?
        WHERE id = (SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'verify' AND expires_at > ?)
          AND status = 'pending'
          AND EXISTS (SELECT 1 FROM email_tokens WHERE token_hash = ? AND user_id = users.id AND purpose = 'enroll')`,
      verifiedAt, tokenHash, now, enrollmentHash),
      db(env, `DELETE FROM email_tokens
        WHERE token_hash = ? AND purpose = 'verify' AND expires_at > ?
          AND EXISTS (SELECT 1 FROM users WHERE id = email_tokens.user_id AND status = 'active')
          AND EXISTS (SELECT 1 FROM email_tokens grant_token WHERE grant_token.token_hash = ?
            AND grant_token.user_id = email_tokens.user_id AND grant_token.purpose = 'enroll')`,
      tokenHash, now, enrollmentHash)
    ]);
    const enrollment = await db(env, "SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'enroll'", enrollmentHash).first();
    if (!enrollment) { return json(400, { error: "The verification link is invalid or expired." }); }
    return json(200, { enrollmentToken });
  }
  if (path === "/auth/invites/accept" && request.method === "POST") {
    const body = await bodyJson(request);
    const inviteHash = await digest(body.token);
    const invite = await db(env, "SELECT user_id, email FROM email_tokens WHERE token_hash = ? AND purpose = 'invite' AND expires_at > ?",
      inviteHash, Date.now()).first();
    if (!invite) { return json(400, { error: "The invitation is invalid or expired." }); }
    const existing = await db(env, "SELECT id FROM users WHERE email = ?", invite.email).first();
    if (existing) { return json(409, { error: "An account already uses this email address." }); }
    const userId = token();
    const enrollmentToken = token();
    const now = Date.now();
    const verifiedAt = new Date(now).toISOString();
    await env.DB.batch([
      db(env, `INSERT INTO users (id, email, display_name, status, created_at, email_verified_at)
        SELECT ?, email, substr(email, 1, min(instr(email, '@') - 1, 80)), 'active', ?, ?
        FROM email_tokens invite
        WHERE invite.token_hash = ? AND invite.purpose = 'invite' AND invite.expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM users WHERE email = invite.email)`,
      userId, verifiedAt, verifiedAt, inviteHash, now),
      db(env, `INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at)
        SELECT ?, 'enroll', id, email, ?, ? FROM users WHERE id = ? AND status = 'active'`,
      await digest(enrollmentToken), now + 15 * 60 * 1000, now, userId),
      db(env, `DELETE FROM email_tokens
        WHERE token_hash = ? AND purpose = 'invite' AND expires_at > ?
          AND EXISTS (SELECT 1 FROM users WHERE id = ?)`,
      inviteHash, now, userId)
    ]);
    const created = await db(env, "SELECT id FROM users WHERE id = ?", userId).first();
    if (!created) {
      const emailTaken = await db(env, "SELECT id FROM users WHERE email = ?", invite.email).first();
      const currentInvite = await db(env, `SELECT token_hash FROM email_tokens
        WHERE token_hash = ? AND purpose = 'invite' AND expires_at > ?`, inviteHash, Date.now()).first();
      return emailTaken && currentInvite
        ? json(409, { error: "An account already uses this email address." })
        : json(400, { error: "The invitation is invalid or expired." });
    }
    return json(200, { enrollmentToken });
  }
  if (path === "/auth/recovery/request" && request.method === "POST") {
    const body = await bodyJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!hasEmailDelivery(env)) { return json(503, { error: "Email delivery is not configured for this site." }); }
    const client = request.headers.get("cf-connecting-ip") || "unknown";
    const allowed = await consumeEmailQuota(env, "recovery-email", email, 3)
      && await consumeEmailQuota(env, "recovery-ip", client, 20);
    const user = await db(env, "SELECT id, email FROM users WHERE email = ? AND status = 'active'", email).first();
    if (user && allowed) {
      const rawToken = token();
      const expires = Date.now() + 30 * 60 * 1000;
      await db(env, "INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'recover', ?, ?, ?, ?)",
        await digest(rawToken), user.id, email, expires, Date.now()).run();
      try {
        const link = new URL("/login#recover=" + encodeURIComponent(rawToken), url.origin).toString();
        await deliverEmail(env, { to: email, subject: "Recover your Ziidi Assist account", text: "Use this link to register a replacement Ziidi Assist passkey: " + link });
      } catch {
        try {
          await db(env, "DELETE FROM email_tokens WHERE token_hash = ?", await digest(rawToken)).run();
        } catch {
          console.error("Recovery token cleanup failed after email delivery failure.");
        }
        console.error("Recovery email delivery failed.");
      }
    }
    return json(200, { ok: true });
  }
  if (path === "/auth/recovery/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const recoverHash = await digest(body.token);
    const enrollmentToken = token();
    const enrollmentHash = await digest(enrollmentToken);
    const now = Date.now();
    await env.DB.batch([
      db(env, `INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at)
        SELECT ?, 'recover-enroll', users.id, users.email, ?, ?
        FROM users JOIN email_tokens recovery ON recovery.user_id = users.id
        WHERE recovery.token_hash = ? AND recovery.purpose = 'recover' AND recovery.expires_at > ?
          AND users.status = 'active'`,
      enrollmentHash, now + 15 * 60 * 1000, now, recoverHash, now),
      db(env, `DELETE FROM email_tokens
        WHERE token_hash = ? AND purpose = 'recover' AND expires_at > ?
          AND EXISTS (SELECT 1 FROM email_tokens grant_token WHERE grant_token.token_hash = ?
            AND grant_token.purpose = 'recover-enroll' AND grant_token.user_id = email_tokens.user_id)`,
      recoverHash, now, enrollmentHash)
    ]);
    const recovery = await db(env, "SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = 'recover-enroll'",
      enrollmentHash).first();
    if (!recovery) { return json(400, { error: "The recovery link is invalid or expired." }); }
    return json(200, { enrollmentToken, recovery: true });
  }
  if (path === "/auth/email/claim/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const tokenHash = await digest(body.token);
    const now = Date.now();
    const claim = await db(env, "SELECT user_id, email FROM email_tokens WHERE token_hash = ? AND purpose = 'claim-email' AND expires_at > ?",
      tokenHash, now).first();
    if (!claim) { return json(400, { error: "The email claim is invalid or expired." }); }
    const verifiedAt = new Date(now).toISOString();
    let updated;
    try {
      const results = await env.DB.batch([
        db(env, `UPDATE users SET email = ?, email_verified_at = ?
          WHERE id = ? AND status = 'active'
            AND EXISTS (SELECT 1 FROM email_tokens WHERE token_hash = ? AND purpose = 'claim-email' AND expires_at > ?)
            AND NOT EXISTS (SELECT 1 FROM users WHERE email = ? AND id != ?)`,
        claim.email, verifiedAt, claim.user_id, tokenHash, now, claim.email, claim.user_id),
        db(env, `DELETE FROM email_tokens
          WHERE token_hash = ? AND purpose = 'claim-email' AND expires_at > ?
            AND EXISTS (SELECT 1 FROM users WHERE id = ? AND email = ? AND email_verified_at = ?)`,
        tokenHash, now, claim.user_id, claim.email, verifiedAt)
      ]);
      updated = Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0);
    } catch (error) {
      const activeUser = await db(env, "SELECT id FROM users WHERE id = ? AND status = 'active'", claim.user_id).first();
      if (!activeUser) { return json(403, { error: "This account is not active." }); }
      const used = await db(env, "SELECT id FROM users WHERE email = ? AND id != ?", claim.email, claim.user_id).first();
      if (used) { return json(409, { error: "This email address is already linked to another account." }); }
      throw error;
    }
    if (updated !== 1) {
      const activeUser = await db(env, "SELECT id FROM users WHERE id = ? AND status = 'active'", claim.user_id).first();
      if (!activeUser) { return json(403, { error: "This account is not active." }); }
      const used = await db(env, "SELECT id FROM users WHERE email = ? AND id != ?", claim.email, claim.user_id).first();
      return used
        ? json(409, { error: "This email address is already linked to another account." })
        : json(400, { error: "The email claim is invalid or expired." });
    }
    return json(200, { ok: true });
  }
  if (path === "/auth/register/options" && request.method === "POST") {
    const body = await bodyJson(request);
    let userId = OWNER_ID;
    let purpose;
    let inviteHash = "";
    const isRecovery = typeof body.recoveryToken === "string" && !!body.recoveryToken;
    const enrollmentInput = isRecovery ? body.recoveryToken : body.enrollmentToken;
    if (typeof enrollmentInput === "string" && enrollmentInput) {
      const enrollmentPurpose = isRecovery ? "recover-enroll" : "enroll";
      const enrollment = await db(env, "SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = ? AND expires_at > ?",
        await digest(enrollmentInput), enrollmentPurpose, Date.now()).first();
      if (!enrollment) { return json(403, { error: "The account verification or recovery has expired. Start again." }); }
      inviteHash = await digest(enrollmentInput);
      userId = enrollment.user_id;
      purpose = isRecovery ? "recover" : "enroll";
    } else if (typeof body.inviteToken === "string" && body.inviteToken) {
      inviteHash = await digest(body.inviteToken);
      const invite = await db(env, "SELECT user_id FROM invites WHERE token_hash = ? AND expires_at > ?", inviteHash, Date.now()).first();
      if (!invite) { return json(403, { error: "The invitation is invalid or expired." }); }
      userId = invite.user_id;
      purpose = "invite";
    }
    const rows = await db(env, "SELECT id, transports FROM credentials WHERE user_id = ?", userId).all();
    const credentials = rows.results || [];
    if (purpose !== "recover" && credentials.length >= MAX_PASSKEYS) { return json(409, { error: "This account already has the maximum number of passkeys." }); }
    if (!purpose && credentials.length === 0) {
      if (!setupToken) { return json(503, { error: "Passkey setup is not configured." }); }
      const supplied = await digest(body.setupToken);
      const expected = await digest(setupToken);
      if (!constantTimeEqual(supplied, expected)) { return json(403, { error: "The setup token is invalid." }); }
      purpose = "setup";
    } else if (!purpose) {
      return json(403, { error: "A valid passkey invitation is required." });
    }
    const user = await db(env, "SELECT email, display_name FROM users WHERE id = ? AND status = 'active'", userId).first();
    if (!user) { return json(403, { error: "This account is not active." }); }
    const rpID = url.hostname;
    const options = await generateRegistrationOptions({
      rpName: "Ziidi Assist",
      rpID,
      userID: new TextEncoder().encode(userId),
      userName: user.email || "owner",
      userDisplayName: user.display_name,
      attestationType: "none",
      excludeCredentials: credentials.map((credential) => ({ id: credential.id, transports: JSON.parse(credential.transports) })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" }
    });
    const attemptId = await makeChallenge(env, request, options, "registration", purpose, inviteHash, userId);
    if (!attemptId) { return json(429, { error: "Too many pending passkey attempts." }); }
    return json(200, { attemptId, options });
  }
  if (path === "/auth/register/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const attempt = await consumeChallenge(env, body.attemptId, "registration", request);
    if (!attempt) { return json(400, { error: "The passkey registration expired. Start again." }); }
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.response, expectedChallenge: attempt.challenge, expectedOrigin: attempt.origin,
        expectedRPID: attempt.rp_id, requireUserVerification: true
      });
    } catch (error) {
      console.error("Passkey registration verification failed:", error.message);
      return json(400, { error: "Passkey registration could not be verified." });
    }
    if (!verification.verified || !verification.registrationInfo.userVerified) {
      return json(400, { error: "Passkey registration could not be verified." });
    }
    const info = verification.registrationInfo;
    const credential = info.credential;
    // A D1 batch commits the new credential, token consumption, recovery cleanup
    // and session together. A failed authorization yields a NULL user_id and
    // the NOT NULL constraint rolls the entire transaction back.
    const userId = attempt.user_id;
    const now = Date.now();
    const count = "(SELECT COUNT(*) FROM credentials WHERE user_id = users.id)";
    let grant;
    const parameters = [userId];
    const cleanup = [];
    if (attempt.purpose === "setup" && setupToken) {
      grant = count + " = 0";
    } else if (attempt.purpose === "invite") {
      grant = count + " < ? AND EXISTS (SELECT 1 FROM invites WHERE user_id = users.id AND token_hash = ? AND expires_at > ?)";
      parameters.push(MAX_PASSKEYS, attempt.invite_hash, now);
      cleanup.push(db(env, "DELETE FROM invites WHERE token_hash = ? AND user_id = ?", attempt.invite_hash, userId));
    } else if (attempt.purpose === "enroll" || attempt.purpose === "recover") {
      const recovery = attempt.purpose === "recover";
      grant = (recovery ? "" : count + " = 0 AND ") +
        "EXISTS (SELECT 1 FROM email_tokens WHERE user_id = users.id AND purpose = ? AND token_hash = ? AND expires_at > ?)";
      parameters.push(recovery ? "recover-enroll" : "enroll", attempt.invite_hash, now);
      cleanup.push(db(env, "DELETE FROM email_tokens WHERE token_hash = ? AND user_id = ?", attempt.invite_hash, userId));
      if (recovery) {
        cleanup.push(
          db(env, "DELETE FROM sessions WHERE user_id = ?", userId),
          db(env, "DELETE FROM credentials WHERE user_id = ? AND id != ?", userId, credential.id),
          db(env, "DELETE FROM invites WHERE user_id = ?", userId),
          db(env, "DELETE FROM email_tokens WHERE user_id = ? AND purpose IN ('recover', 'recover-enroll', 'enroll')", userId)
        );
      }
    } else {
      return json(403, { error: "Start a new passkey registration." });
    }
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) : "";
    const sessionToken = token();
    try {
      await env.DB.batch([
        db(env, `INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM users WHERE id = ? AND status = 'active' AND ${grant}))`,
          credential.id, Buffer.from(credential.publicKey).toString("base64url"), credential.counter,
          JSON.stringify(body.response?.response?.transports || []), label || "Passkey", new Date(now).toISOString(),
          info.credentialDeviceType, info.credentialBackedUp ? 1 : 0, ...parameters),
        ...cleanup,
        db(env, "INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)",
          await digest(sessionToken), credential.id, now + SESSION_TTL, userId)
      ]);
    } catch (error) {
      if (!/constraint/i.test(String(error?.cause || error))) { throw error; }
      const activeUser = await db(env, "SELECT id FROM users WHERE id = ? AND status = 'active'", userId).first();
      if (!activeUser) { return json(403, { error: "This account is not active." }); }
      const duplicate = await db(env, "SELECT id FROM credentials WHERE id = ?", credential.id).first();
      const credentialCount = await db(env, "SELECT COUNT(*) AS total FROM credentials WHERE user_id = ?", userId).first();
      if (duplicate) { return json(409, { error: "This passkey cannot be added to the account." }); }
      if (credentialCount.total >= MAX_PASSKEYS && attempt.purpose !== "recover") {
        return json(409, { error: "This passkey cannot be added to the account." });
      }
      if (attempt.purpose === "setup" && credentialCount.total > 0) {
        return json(409, { error: "Initial passkey setup has already been completed." });
      }
      if (attempt.purpose === "invite") {
        const invite = await db(env, "SELECT token_hash FROM invites WHERE token_hash = ? AND user_id = ? AND expires_at > ?",
          attempt.invite_hash, userId, Date.now()).first();
        if (!invite) { return json(403, { error: "The invitation is invalid or expired." }); }
      }
      if (attempt.purpose === "enroll" || attempt.purpose === "recover") {
        const enrollmentPurpose = attempt.purpose === "recover" ? "recover-enroll" : "enroll";
        const enrollment = await db(env, "SELECT token_hash FROM email_tokens WHERE token_hash = ? AND user_id = ? AND purpose = ? AND expires_at > ?",
          attempt.invite_hash, userId, enrollmentPurpose, Date.now()).first();
        if (!enrollment) { return json(403, { error: "The account verification or recovery has expired. Start again." }); }
      }
      return json(409, { error: "This passkey cannot be added to the account." });
    }
    const cookie = makeCookie(request, sessionToken, Math.floor(SESSION_TTL / 1000));
    return json(200, { ok: true }, { "set-cookie": cookie });
  }
  if (path === "/auth/login/options" && request.method === "POST") {
    const body = await bodyJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (body.discoverable === true) {
      const options = await generateAuthenticationOptions({ rpID: url.hostname, userVerification: "required" });
      const attemptId = await makeChallenge(env, request, options, "authentication", "discover", "", "");
      if (!attemptId) { return json(429, { error: "Too many pending passkey attempts." }); }
      return json(200, { attemptId, options });
    }
    const account = email
      ? await db(env, "SELECT id, status FROM users WHERE email = ?", email).first()
      : await db(env, "SELECT id, status FROM users WHERE id = ?", OWNER_ID).first();
    const unavailable = { error: "Unable to start sign-in. If you have an account, request a recovery link." };
    if (!account || account.status !== "active") { return json(401, unavailable); }
    const rows = await db(env, "SELECT id, transports FROM credentials WHERE user_id = ?", account.id).all();
    const credentials = rows.results || [];
    if (!credentials.length) { return json(401, unavailable); }
    const options = await generateAuthenticationOptions({
      rpID: url.hostname,
      allowCredentials: credentials.map((credential) => ({ id: credential.id, transports: JSON.parse(credential.transports) })),
      userVerification: "required"
    });
    const attemptId = await makeChallenge(env, request, options, "authentication", "login", "", account.id);
    if (!attemptId) { return json(429, { error: "Too many pending passkey attempts." }); }
    return json(200, { attemptId, options });
  }
  if (path === "/auth/login/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const attempt = await consumeChallenge(env, body.attemptId, "authentication", request);
    if (!attempt) { return json(400, { error: "The sign-in attempt expired. Try again." }); }
    const id = body.response?.id;
    if (typeof id !== "string") { return json(400, { error: "Missing passkey response." }); }
    const discoverable = attempt.purpose === "discover";
    const row = discoverable
      ? await db(env, "SELECT * FROM credentials WHERE id = ?", id).first()
      : await db(env, "SELECT * FROM credentials WHERE id = ? AND user_id = ?", id, attempt.user_id).first();
    if (discoverable && row && body.response.response?.userHandle !== Buffer.from(row.user_id).toString("base64url")) {
      return json(401, { error: "Use account-specific sign-in for this passkey." });
    }
    if (!row) { return json(401, { error: "This passkey is not registered." }); }
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: attempt.challenge,
        expectedOrigin: attempt.origin,
        expectedRPID: attempt.rp_id,
        credential: { id: row.id, publicKey: Buffer.from(row.public_key, "base64url"), counter: row.counter, transports: JSON.parse(row.transports) },
        requireUserVerification: true
      });
    } catch (error) {
      console.error("Passkey sign-in verification failed:", error.message);
      return json(401, { error: "Passkey sign-in could not be verified." });
    }
    if (!verification.verified || !verification.authenticationInfo.userVerified) { return json(401, { error: "Passkey sign-in could not be verified." }); }
    const user = await db(env, "SELECT status FROM users WHERE id = ?", row.user_id).first();
    if (!user || user.status !== "active") { return json(401, { error: "This account is unavailable." }); }
    const updated = await db(env, "UPDATE credentials SET counter = ? WHERE id = ? AND user_id = ? AND counter = ? RETURNING id",
      verification.authenticationInfo.newCounter, id, row.user_id, row.counter).first();
    if (!updated) { return json(401, { error: "This passkey is no longer registered." }); }
    const cookie = await createSession(env, request, row.user_id, id);
    if (!cookie) {
      const active = await db(env, "SELECT status FROM users WHERE id = ?", row.user_id).first();
      return active?.status === "active"
        ? json(401, { error: "This passkey is no longer registered." })
        : json(401, { error: "This account is unavailable." });
    }
    return json(200, { ok: true }, { "set-cookie": cookie });
  }
  if (path === "/auth/logout" && request.method === "POST") {
    const current = await requireSession(env, request);
    if (!current) { return json(401, { error: "Sign in with a passkey to continue." }); }
    const hash=await digest(current.id);
    await env.DB.batch([db(env,"DELETE FROM monitor_delivery WHERE token IN (SELECT token FROM monitor_devices WHERE session_hash=?)",hash),
      db(env,"DELETE FROM monitor_devices WHERE session_hash=?",hash), db(env,"DELETE FROM sessions WHERE token_hash=?",hash)]);
    return json(200, { ok: true }, { "set-cookie": makeCookie(request, "", 0) });
  }

  const current = await requireSession(env, request);
  if (!current) { return json(401, { error: "Sign in with a passkey to continue." }); }
  if (path === "/auth/credentials" && (request.method === "GET" || request.method === "HEAD")) {
    const rows = await db(env, "SELECT id, label, created_at, device_type, backed_up FROM credentials WHERE user_id = ? ORDER BY created_at",
      current.userId).all();
    return json(200, { emailAvailable: hasEmailDelivery(env), credentials: (rows.results || []).map((row) => ({
      id: row.id, label: row.label, createdAt: row.created_at, deviceType: row.device_type, backedUp: !!row.backed_up
    })) });
  }
  if (path === "/auth/credentials/revoke" && request.method === "POST") {
    const body = await bodyJson(request);
    const results = await env.DB.batch([
      db(env, "DELETE FROM credentials WHERE id = ? AND user_id = ? AND EXISTS (SELECT 1 FROM credentials other WHERE other.user_id = credentials.user_id AND other.id <> credentials.id)",
        body.id, current.userId),
      db(env, "DELETE FROM sessions WHERE credential_id = ? AND user_id = ? AND NOT EXISTS (SELECT 1 FROM credentials WHERE id = ? AND user_id = ?)",
        body.id, current.userId, body.id, current.userId)
    ]);
    const deleted = Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0) > 0;
    if (!deleted) {
      const owned = await db(env, "SELECT id FROM credentials WHERE id = ? AND user_id = ?", body.id, current.userId).first();
      return owned
        ? json(409, { error: "The last passkey cannot be revoked. Add another first." })
        : json(404, { error: "Passkey not found." });
    }
    return json(200, { ok: true });
  }
  if (path === "/auth/invites" && request.method === "POST") {
    const count = await db(env, "SELECT COUNT(*) AS total FROM credentials WHERE user_id = ?", current.userId).first();
    if (count.total >= MAX_PASSKEYS) { return json(409, { error: "This account already has two passkeys." }); }
    const invite = token();
    const expires = Date.now() + INVITE_TTL;
    await db(env, "DELETE FROM invites WHERE expires_at <= ? OR user_id = ?", Date.now(), current.userId).run();
    await db(env, "INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, ?)",
      await digest(invite), expires, current.userId).run();
    return json(200, { token: invite, expiresAt: new Date(expires).toISOString() });
  }
  if (path === "/auth/invites/email" && request.method === "POST") {
    const body = await bodyJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json(400, { error: "Enter a valid email address." });
    }
    if (!hasEmailDelivery(env)) { return json(503, { error: "Email delivery is not configured for this site." }); }
    const client = request.headers.get("cf-connecting-ip") || "unknown";
    if (!await consumeEmailQuota(env, "invite-email", email, 3)
      || !await consumeEmailQuota(env, "invite-ip", client, 20)) {
      return json(429, { error: "Too many email requests. Try again later." });
    }
    if (await db(env, "SELECT id FROM users WHERE email = ?", email).first()) {
      return json(409, { error: "An account already uses this email address." });
    }
    const rawToken = token();
    const expires = Date.now() + INVITE_TTL;
    await db(env, "INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'invite', ?, ?, ?, ?)",
      await digest(rawToken), current.userId, email, expires, Date.now()).run();
    try {
      const link = new URL("/login#account-invite=" + encodeURIComponent(rawToken), url.origin).toString();
      await deliverEmail(env, { to: email, subject: "Invitation to Ziidi Assist", text: "Create your private Ziidi Assist account: " + link });
    } catch (error) {
      await db(env, "DELETE FROM email_tokens WHERE token_hash = ?", await digest(rawToken)).run();
      throw error;
    }
    return json(200, { ok: true });
  }
  if (path === "/auth/email/claim" && request.method === "POST") {
    const body = await bodyJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json(400, { error: "Enter a valid email address." });
    }
    if (!hasEmailDelivery(env)) { return json(503, { error: "Email delivery is not configured for this site." }); }
    const client = request.headers.get("cf-connecting-ip") || "unknown";
    if (!await consumeEmailQuota(env, "claim-email", email, 3)
      || !await consumeEmailQuota(env, "claim-ip", client, 20)) {
      return json(429, { error: "Too many email requests. Try again later." });
    }
    const used = await db(env, "SELECT id FROM users WHERE email = ? AND id != ?", email, current.userId).first();
    if (used) { return json(409, { error: "This email address is already linked to another account." }); }
    const rawToken = token();
    await db(env, "INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'claim-email', ?, ?, ?, ?)",
      await digest(rawToken), current.userId, email, Date.now() + INVITE_TTL, Date.now()).run();
    try {
      const link = new URL("/login#claim=" + encodeURIComponent(rawToken), url.origin).toString();
      await deliverEmail(env, { to: email, subject: "Confirm your Ziidi Assist email", text: "Confirm this email address for your Ziidi Assist account: " + link });
    } catch (error) {
      await db(env, "DELETE FROM email_tokens WHERE token_hash = ?", await digest(rawToken)).run();
      throw error;
    }
    return json(200, { ok: true });
  }
  return json(404, { error: "Unknown authentication endpoint." });
}

export default {
  async scheduled(event, env) {
    if (event.cron === "10 16 * * *") {
      await collectIntelligence(env.DB, async () => (await marketData.withMarketHistory(env, {snapshots: []})).snapshots);
      return;
    }
    if (event.cron === "*/5 * * * *") {
      try { await pruneExpiredEmailLimits(env.DB); }
      catch { console.warn("Email quota cleanup deferred"); }
      try { await syncResearchAlerts(env); }
      catch { console.warn("Research alert collection deferred"); }
      await monitor.deliver(env, 10);
      return;
    }
    if (marketData.status(env).available) {
      await marketData.captureMarketDay({env});
      const archive = await marketData.withMarketHistory(env,{snapshots:[]});
      await monitor.monitorTick(env,monitor.latestDay(archive));
    }
  },
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/healthz" && (request.method === "GET" || request.method === "HEAD")) {
        return json(200, { ok: true });
      }
      if ((url.pathname === "/login" || url.pathname === "/auth.js") && (request.method === "GET" || request.method === "HEAD")) {
        const asset = await env.ASSETS.fetch(request);
        return withSecurityHeaders(request, asset);
      }
      if (PUBLIC_PWA_ASSETS.has(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
        const asset = await env.ASSETS.fetch(request);
        return withSecurityHeaders(request, asset);
      }
      if (url.pathname === "/api/v1/issuer-intelligence" && request.method === "GET") {
        const snapshot = await readIntelligence(env.DB);
        return withSecurityHeaders(request, snapshot
          ? json(200, snapshot) : json(503, { error: "Issuer indexing has not run yet." }));
      }
      if (url.pathname.startsWith("/auth/")) {
        return withSecurityHeaders(request, await routeAuth(request, env, url));
      }
      if (url.pathname === "/") {
        const current = await requireSession(env, request);
        if (!current) { return withSecurityHeaders(request, loginRedirect()); }
        const asset = await env.ASSETS.fetch(request);
        return withSecurityHeaders(request, asset);
      }
      if (url.pathname.startsWith("/api/")) {
        const current = await requireSession(env, request);
        if (!current) { return withSecurityHeaders(request, json(401, { error: "Sign in with a passkey to continue." })); }
        if (url.pathname === "/api/health" && request.method === "GET") {
          const marketStatus = marketData.status(env);
          const hasAI = await aiEnabled(env);
          return withSecurityHeaders(request, json(200, {
            ai: hasAI, assistance: hasAI ? "workers-ai" : "on-device",
            refresh: marketStatus.available,
            marketData: marketStatus
          }));
        }
        if (url.pathname === "/api/v1/monitor" || url.pathname.startsWith("/api/v1/monitor/")) {
          const response = await monitor.route(request,env,url,current,{json,bodyJson,sameOrigin});
          if (response.ok && url.pathname.endsWith("/orders/import")) ctx?.waitUntil(monitor.deliver(env));
          if (response.ok && url.pathname.endsWith("/rules")) {
            const archive = await marketData.withMarketHistory(env,{snapshots:[]});
            await monitor.evaluate(env,current.userId,monitor.latestDay(archive));
          }
          return withSecurityHeaders(request,response);
        }
        if (url.pathname.startsWith(ledger.prefix + "/")) {
          const result = await ledger.handle({
            url, method: request.method, trusted: sameOrigin(request), readBody: () => bodyJson(request, 32768),
            loadPortfolio: async () => {
              await ensureUserData(env, request, current.userId);
              return getData(env, current.userId, "portfolio");
            },
            loadPrices: async () => {
              await ensureUserData(env, request, current.userId);
              return marketData.withMarketHistory(env, await getData(env, current.userId, "prices"));
            },
            writeEntry: async entry => {
              await ensureUserData(env, request, current.userId);
              const record = await getPortfolioRecord(env, current.userId);
              const applied = ledger.append(record.portfolio, entry);
              if (applied.created) await savePortfolio(env, current.userId, record.raw, record.portfolio);
              return applied;
            }
          });
          return withSecurityHeaders(request,json(result.status,result.body));
        }
        const shellAlpha = request.method === "GET" && url.pathname.startsWith(researchShell.researchPrefix + "/")
          && url.pathname !== researchShell.researchLibraryPath && url.pathname.slice(researchShell.researchPrefix.length + 1).length > 0;
        if (url.pathname === researchShell.researchEditionPath || url.pathname === researchShell.researchLibraryPath || url.pathname === researchShell.documentSearchPath || shellAlpha) {
          const result = await researchShell.handle({ path: url.pathname, method: request.method, url, userId: current.userId, publicOnly: true, trusted: sameOrigin(request), vectorAdapter: env.VECTOR_ADAPTER, researchHandler: research.handle, researchOptions: { load: async () => { await ensureUserData(env, request, current.userId); const [portfolio, prices] = await Promise.all([getData(env, current.userId, "portfolio"), getData(env, current.userId, "prices")]); return { portfolio, prices: await marketData.withMarketHistory(env, prices) }; } } });
          if (result) { return withSecurityHeaders(request, json(result.status, result.body, result.headers)); }
        }
        if (url.pathname === research.prefix || url.pathname.startsWith(research.prefix + "/")) {
          const report = await research.handle({
            path: url.pathname, method: request.method, trusted: sameOrigin(request),
            readBody: () => bodyJson(request, 4096),
            load: async () => {
              await ensureUserData(env, request, current.userId);
              const [portfolio, prices] = await Promise.all([
                getData(env, current.userId, "portfolio"), getData(env, current.userId, "prices")
              ]);
              return { portfolio, prices: await marketData.withMarketHistory(env, prices) };
            }
          });
          return withSecurityHeaders(request, json(200, report));
        }
        if (url.pathname === documentDesk.prefix || url.pathname.startsWith(documentDesk.prefix + "/")
          || url.pathname === documentDesk.briefingPrefix || url.pathname.startsWith(documentDesk.briefingPrefix + "/")
          || url.pathname === documentDesk.comparisonPrefix) {
          const data = await loadDocumentDesk(env, request);
          const result = documentDesk.handle({ path: url.pathname, method: request.method, data, url });
          return withSecurityHeaders(request, json(result.status, result.body));
        }
        if (url.pathname === documentStoragePrivateBase() || url.pathname.startsWith(documentStoragePrivateBase() + "/")) {
          if ((request.method === "POST" || request.method === "DELETE") && !sameOrigin(request)) {
            return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." }));
          }
          const storage = await getDocumentStorage(env);
          const result = await handlePrivateDocuments({
            method: request.method,
            url,
            body: request.method === "POST" ? await bodyJson(request, MAX_PRIVATE_DOCUMENT_BYTES) : null,
            session: current,
            db: (sql, ...values) => db(env, sql, ...values),
            storage
          });
          return withSecurityHeaders(request, json(result.status, result.body));
        }
        if (url.pathname === "/api/refresh" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          await ensureUserData(env, request, current.userId);
          const result = await marketData.refresh({ env, userId: current.userId });
          ctx?.waitUntil(marketData.withMarketHistory(env,{snapshots:[]}).then(archive => monitor.monitorTick(env,monitor.latestDay(archive))));
          return withSecurityHeaders(request, json(200, result));
        }
        if (url.pathname === "/api/mpesa/preview" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          const body = await bodyJson(request, MAX_STATEMENT_BODY_SIZE);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return withSecurityHeaders(request, json(400, { error: "Send a valid CSV preview request." }));
          }
          const transactions = mpesaImport.parseCsv(body.csv);
          await ensureUserData(env, request, current.userId);
          const { portfolio } = await getPortfolioRecord(env, current.userId);
          const existing = new Map((portfolio.mpesaImports || []).map((item) => [item.id, item]));
          const duplicateIds = [];
          for (const transaction of transactions) {
            const previous = existing.get(transaction.id);
            if (previous && !mpesaImport.sameTransaction(previous, transaction)) {
              return withSecurityHeaders(request, json(409, {
                error: "An imported transaction ID already exists with different details. Check the statement before importing."
              }));
            }
            if (previous) { duplicateIds.push(transaction.id); }
          }
          return withSecurityHeaders(request, json(200, { transactions, duplicateIds }));
        }
        if (url.pathname === "/api/mpesa/import" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          const body = await bodyJson(request, MAX_STATEMENT_BODY_SIZE);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return withSecurityHeaders(request, json(400, { error: "Send a valid statement import request." }));
          }
          if (body.consent !== true) {
            return withSecurityHeaders(request, json(400, { error: "Confirm that you chose this statement and want to store it in your private account." }));
          }
          const transactions = mpesaImport.parseCsv(body.csv);
          await ensureUserData(env, request, current.userId);
          const stored = await getPortfolioRecord(env, current.userId);
          const result = mpesaImport.importTransactions(stored.portfolio, transactions, new Date().toISOString());
          if (result.imported) { await savePortfolio(env, current.userId, stored.raw, stored.portfolio); }
          return withSecurityHeaders(request, json(200, { ...result, portfolio: stored.portfolio }));
        }
        if (url.pathname === "/api/mpesa/reconcile" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          const body = await bodyJson(request);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return withSecurityHeaders(request, json(400, { error: "Send a valid reconciliation request." }));
          }
          if (body.confirm !== true) {
            return withSecurityHeaders(request, json(400, { error: "Confirm the selected mappings before updating your ledger." }));
          }
          await ensureUserData(env, request, current.userId);
          const stored = await getPortfolioRecord(env, current.userId);
          const prices = await getData(env, current.userId, "prices");
          const result = mpesaImport.reconcile(stored.portfolio, body.decisions, prices.stocks);
          await savePortfolio(env, current.userId, stored.raw, stored.portfolio);
          return withSecurityHeaders(request, json(200, { ...result, portfolio: stored.portfolio }));
        }
        if (url.pathname === "/api/mpesa/delete" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          const body = await bodyJson(request);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return withSecurityHeaders(request, json(400, { error: "Send a valid deletion request." }));
          }
          if (body.confirm !== true) {
            return withSecurityHeaders(request, json(400, { error: "Confirm deletion of imported statement data." }));
          }
          await ensureUserData(env, request, current.userId);
          const stored = await getPortfolioRecord(env, current.userId);
          const result = mpesaImport.deleteImports(stored.portfolio);
          if (result.deleted) { await savePortfolio(env, current.userId, stored.raw, stored.portfolio); }
          return withSecurityHeaders(request, json(200, { ...result, portfolio: stored.portfolio }));
        }
        if (url.pathname === "/api/insights" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          if (!await aiEnabled(env)) { return withSecurityHeaders(request, json(503, { error: "Workers AI is unavailable." })); }
          const body = await bodyJson(request, 8192);
          const question = typeof body?.question === "string" ? body.question.trim() : "";
          if (!question || question.length > 1200) { return withSecurityHeaders(request, json(400, { error: "Enter a question of up to 1,200 characters." })); }
          await ensureUserData(env, request, current.userId);
          const [portfolio, prices] = await Promise.all(["portfolio", "prices"].map(key => getData(env, current.userId, key)));
          const evidence = portfolioEvidence(portfolio, await marketData.withMarketHistory(env, prices), question);
          const text = await generateAnswer(env.AI, question, evidence);
          return withSecurityHeaders(request, json(200, { text, asOf: evidence.quoteDate, model: "gpt-oss-20b" }));
        }
        return withSecurityHeaders(request, json(404, { error: "Unknown endpoint." }));
      }
      if (url.pathname === "/data/portfolio.json" || url.pathname === "/data/prices.json") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return withSecurityHeaders(request, json(405, { error: "Method not allowed." }));
        }
        const current = await requireSession(env, request);
        if (!current) { return withSecurityHeaders(request, loginRedirect()); }
        await ensureUserData(env, request, current.userId);
        if (request.method === "HEAD") {
          return withSecurityHeaders(request, new Response(null, { headers: { "content-type": "application/json; charset=utf-8" } }));
        }
        const key = url.pathname.endsWith("portfolio.json") ? "portfolio" : "prices";
        const data = await getData(env, current.userId, key);
        return withSecurityHeaders(request, json(200, key === "prices" ? await marketData.withMarketHistory(env, data) : data));
      }
      if (url.pathname.startsWith("/data/")) { return withSecurityHeaders(request, json(404, { error: "Not found." })); }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return withSecurityHeaders(request, json(405, { error: "Method not allowed." }));
      }
      const current = await requireSession(env, request);
      if (!current) { return withSecurityHeaders(request, loginRedirect()); }
      const asset = await env.ASSETS.fetch(request);
      return withSecurityHeaders(request, asset);
    } catch (error) {
      if (error.status) { return withSecurityHeaders(request, json(error.status, { error: error.message })); }
      console.error("Dashboard request failed:", error.message);
      return withSecurityHeaders(request, json(500, { error: "The request could not be completed." }));
    }
  }
};
