#!/usr/bin/env node
/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : server.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
/*
 * Serves tenant-scoped portfolios behind passkey-authenticated accounts.
 * Credentials and account data live in DATA_DIR, never in a public route.
 */
"use strict";

const ledger = require("./scripts/performance-ledger");
const research = require("./scripts/research/index.js");
const crypto = require("crypto");
const http = require("http");
const fs = require("fs");
const path = require("path");
const {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} = require("@simplewebauthn/server");
const marketData = require("./scripts/market-data");
const { createNodeMarketCache } = require("./scripts/node-market-cache");
const mpesaImport = require("./scripts/mpesa-import");
const documentDesk = require("./scripts/document-desk.js");
const researchShell = require("./scripts/research-shell.js");
const documentStorage = require("./scripts/document-storage");

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_CHALLENGES_PER_SCOPE = 100;
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PASSKEYS = 2;
const MAX_BODY_SIZE = 200 * 1024;
const MAX_STATEMENT_BODY_SIZE = 256 * 1024;
const MAX_PRIVATE_DOCUMENT_BYTES = 2 * 1024 * 1024;
const OWNER_ID = "legacy-owner";

function loadEnv() {
  try {
    const text = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
    text.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !m[0].trim().startsWith("#") && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    });
  } catch (e) {
    if (e.code !== "ENOENT") { throw e; }
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2"
};
const PUBLIC_PWA_ASSETS = new Set([
  "/manifest.webmanifest", "/offline.html", "/css/offline.css", "/css/design-tokens.css", "/css/product-shell.css", "/css/auth-redesign.css", "/icons/ziidi-mark.svg",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png"
]);

function createPrivateDocumentDb() {
  const documents = new Map();
  function statement(sql, values) {
    const normalized = String(sql || "").replace(/\s+/g, " ").trim();
    const compute = async () => {
      if (normalized.startsWith("INSERT INTO documents")) {
        const row = { id: String(values[0] || ""), user_id: String(values[1] || ""), source_type: String(values[2] || ""),
          title: String(values[3] || ""), status: String(values[4] || "uploaded"), encryption_key_id: String(values[5] || ""),
          uploaded_at: String(values[6] || ""), source_url: String(values[7] || ""), size_bytes: Number(values[8] || 0) };
        if ([...documents.values()].some(existing => existing.id === row.id)) {
          throw Object.assign(new Error("UNIQUE constraint failed: documents.id"), { status: 409 });
        }
        documents.set(row.user_id + "\u0000" + row.id, row);
        return { results: [], meta: { changes: 1 } };
      }
      if (normalized.startsWith("UPDATE documents SET status = ?")) {
        const [status, userId, documentId, expectedStatus] = values;
        const row = documents.get(String(userId || "") + "\u0000" + String(documentId || ""));
        if (row && row.status === expectedStatus) { row.status = String(status); return { results: [], meta: { changes: 1 } }; }
        return { results: [], meta: { changes: 0 } };
      }
      if (normalized.startsWith("DELETE FROM documents")) {
        const [userId, documentId, expectedStatus] = values;
        const key = String(userId || "") + "\u0000" + String(documentId || "");
        const row = documents.get(key);
        const removed = row && (!expectedStatus || row.status !== expectedStatus) ? documents.delete(key) : false;
        return { results: [], meta: { changes: removed ? 1 : 0 } };
      }
      if (normalized.startsWith("DELETE FROM private_document_facts")) { return { results: [] }; }
      if (normalized.startsWith("SELECT") && normalized.includes("FROM documents")) {
        if (normalized.includes("ORDER BY")) {
          const userId = String(values[0] || "");
          const rows = [];
          documents.forEach((row, key) => {
            const separator = key.indexOf("\u0000");
            const rowUserId = separator >= 0 ? String(row.user_id || "") : "";
            const rowId = separator >= 0 ? String(row.id || "") : key;
            if (rowUserId === userId && (!normalized.includes("status = 'uploaded'") || row.status === "uploaded")) {
              rows.push(Object.assign({}, row, { id: rowId }));
            }
          });
          rows.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
          return { results: rows };
        }
        if (normalized.includes("WHERE id = ?")) {
          const row = [...documents.values()].find(item => item.id === String(values[0] || "")) || null;
          return { results: row ? [row] : [] };
        }
        const row = documents.get(String(values[0] || "") + "\u0000" + String(values[1] || "")) || null;
        if (row && normalized.includes("status = 'uploaded'") && row.status !== "uploaded") { return { results: [] }; }
        return { results: row ? [row] : [] };
      }
      return { results: [] };
    };
    const result = compute();
    const all = async () => result;
    const first = async () => (await result).results[0] || null;
    const run = async () => (await result).meta || { ok: true, meta: { changes: 1 } };
    return { all, first, run };
  }
  const db = (sql, ...values) => statement(sql, values);
  return db;
}

function createServer(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const fetchImpl = opts.fetchImpl || fetch;
  const webauthn = opts.webauthn || {
    generateAuthenticationOptions, generateRegistrationOptions,
    verifyAuthenticationResponse, verifyRegistrationResponse
  };
  const documentDeskFixture = opts.documentDeskFixture;
  const publicDir = path.join(__dirname, "public");
  const sourceDataDir = path.join(publicDir, "data");
  const dataDir = path.resolve(opts.dataDir || env.DATA_DIR || path.join(__dirname, ".data"));
  const authFile = path.join(dataDir, "auth.json");
  const configuredOrigin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || "";
  const setupToken = env.AUTH_SETUP_TOKEN || "";
  const sessions = new Map();
  const challenges = new Map();
  const emailAttempts = new Map();
  let allowedHosts = [];

  if (env.NODE_ENV === "production" && (!configuredOrigin || new URL(configuredOrigin).protocol !== "https:")) {
    throw new Error("Set APP_ORIGIN to the site's HTTPS origin before starting in production.");
  }
  if (setupToken && setupToken.length < 32) {
    throw new Error("AUTH_SETUP_TOKEN must be at least 32 characters.");
  }

  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  for (const name of ["portfolio.json", "prices.json"]) {
    const target = path.join(dataDir, name);
    try {
      fs.copyFileSync(path.join(sourceDataDir, name), target, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(target, 0o600);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }

  function readState() {
    if (!fs.existsSync(authFile)) {
      return { credentials: [], invites: [], users: [{ id: OWNER_ID, email: null, displayName: "Owner", status: "active", legacy: true }], emailTokens: [] };
    }
    const state = JSON.parse(fs.readFileSync(authFile, "utf8"));
    if (!state || !Array.isArray(state.credentials) || !Array.isArray(state.invites)) {
      throw new Error("Passkey storage is invalid; refusing to reset authentication data.");
    }
    let changed = false;
    if (!Array.isArray(state.users)) {
      state.users = [{ id: OWNER_ID, email: null, displayName: "Owner", status: "active", legacy: true }];
      changed = true;
    }
    if (!Array.isArray(state.emailTokens)) { state.emailTokens = []; changed = true; }
    state.credentials.forEach((item) => { if (!item.userId) { item.userId = OWNER_ID; changed = true; } });
    state.invites.forEach((item) => { if (!item.userId) { item.userId = OWNER_ID; changed = true; } });
    if (!state.users.some((user) => user.id === OWNER_ID)) {
      state.users.push({ id: OWNER_ID, email: null, displayName: "Owner", status: "active", legacy: true });
      changed = true;
    }
    if (changed) { writeState(state); }
    return state;
  }

  function writeState(state) {
    const tmp = authFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, authFile);
    fs.chmodSync(authFile, 0o600);
  }

  function sendJson(res, status, body, headers, headOnly = false) {
    const serialized = JSON.stringify(body);
    const responseHeaders = Object.assign({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }, headers || {});
    if (headOnly) { responseHeaders["content-length"] = Buffer.byteLength(serialized); }
    res.writeHead(status, responseHeaders);
    res.end(headOnly ? undefined : serialized);
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0;
      let tooLarge = false;
      const chunks = [];
      req.on("data", (chunk) => {
        if (tooLarge) { return; }
        size += chunk.length;
        if (size > limit) {
          tooLarge = true;
          chunks.length = 0;
          reject(Object.assign(new Error("Request is too large."), { status: 413 }));
        } else { chunks.push(chunk); }
      });
      req.on("end", () => { if (!tooLarge) { resolve(Buffer.concat(chunks).toString("utf8")); } });
      req.on("error", (error) => { if (!tooLarge) { reject(error); } });
    });
  }

  async function readJson(req, limit) {
    try { return JSON.parse(await readBody(req, limit || MAX_BODY_SIZE)); }
    catch (e) {
      if (e.status) { throw e; }
      throw Object.assign(new Error("Send a valid JSON request."), { status: 400 });
    }
  }

  function originFor(req) {
    if (configuredOrigin) { return new URL(configuredOrigin).origin; }
    const host = (req.headers.host || "").toLowerCase();
    const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    return (forwarded === "https" ? "https://" : "http://") + host;
  }

  function hostAllowed(req) {
    const host = (req.headers.host || "").toLowerCase();
    if (!allowedHosts.length) { return false; }
    return allowedHosts.includes(host);
  }

  function trusted(req) {
    if (!hostAllowed(req)) { return false; }
    const origin = req.headers.origin;
    if (!origin) { return false; }
    try {
      const parsed = new URL(origin);
      return parsed.origin === originFor(req) && allowedHosts.includes(parsed.host.toLowerCase());
    } catch (_) { return false; }
  }

  function setSecurityHeaders(req, res) {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    res.setHeader("cache-control", "no-store");
    if (originFor(req).startsWith("https:")) { res.setHeader("strict-transport-security", "max-age=31536000; includeSubDomains"); }
  }

  function sessionCookieName(req) {
    return originFor(req).startsWith("https:") ? "__Host-admin_session" : "admin_session";
  }

  function sessionId(req) {
    const cookieName = sessionCookieName(req);
    const raw = req.headers.cookie || "";
    const entry = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(cookieName + "="));
    return entry ? entry.slice(cookieName.length + 1) : "";
  }

  function getSession(req, state = readState()) {
    const id = sessionId(req);
    const session = id && sessions.get(id);
    if (!session || session.expiresAt <= Date.now()) {
      if (id) { sessions.delete(id); }
      return null;
    }
    if (!state.users.some((user) => user.id === session.userId && user.status === "active")) {
      sessions.delete(id);
      return null;
    }
    return session;
  }

  function setSessionCookie(req, res, id) {
    const secure = originFor(req).startsWith("https:");
    const name = sessionCookieName(req);
    res.setHeader("set-cookie", name + "=" + id + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + Math.floor(SESSION_TTL_MS / 1000) + (secure ? "; Secure" : ""));
  }

  function clearSessionCookie(req, res) {
    const secure = originFor(req).startsWith("https:");
    res.setHeader("set-cookie", sessionCookieName(req) + "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" + (secure ? "; Secure" : ""));
  }

  function addSession(req, res, userId, credentialId) {
    const id = crypto.randomBytes(32).toString("base64url");
    sessions.set(id, { userId, credentialId, expiresAt: Date.now() + SESSION_TTL_MS });
    setSessionCookie(req, res, id);
  }

  function requireSession(req, res, state = readState()) {
    const current = getSession(req, state);
    if (current) { return current; }
    if (req.method === "GET" || req.method === "HEAD") {
      res.writeHead(303, { location: "/login", "cache-control": "no-store", "referrer-policy": "no-referrer" });
      res.end();
    } else { sendJson(res, 401, { error: "Sign in with a passkey to continue." }); }
    return false;
  }

  function checkOrigin(req, res) {
    if (!trusted(req)) { sendJson(res, 403, { error: "Request origin not allowed." }); return false; }
    return true;
  }

  function makeChallenge(req, type, data, challenge) {
    const now = Date.now();
    for (const [id, item] of challenges) { if (item.expiresAt <= now) { challenges.delete(id); } }
    const scopeMatches = data?.discoverable === true
      ? item => item.discoverable === true
      : item => item.type === type && item.userId === data?.userId;
    if ([...challenges.values()].filter(item => item.expiresAt > now && scopeMatches(item)).length >= MAX_PENDING_CHALLENGES_PER_SCOPE) {
      throw Object.assign(new Error("Too many pending passkey attempts."), { status: 429 });
    }
    const attemptId = crypto.randomBytes(24).toString("base64url");
    challenges.set(attemptId, Object.assign({
      type, challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS,
      origin: originFor(req), rpID: new URL(originFor(req)).hostname
    }, data || {}));
    return attemptId;
  }

  function cleanInvites(state) {
    state.invites = state.invites.filter((invite) => invite.expiresAt > Date.now());
  }

  function digestToken(token) {
    return crypto.createHash("sha256").update(String(token || "")).digest("hex");
  }

  function consumeEmailQuota(action, subject, limit) {
    const key = action + ":" + digestToken(subject);
    const now = Date.now();
    const prior = emailAttempts.get(key);
    const next = !prior || prior.windowStartedAt <= now - 60 * 60 * 1000
      ? { windowStartedAt: now, attempts: 1 }
      : { windowStartedAt: prior.windowStartedAt, attempts: prior.attempts + 1 };
    emailAttempts.set(key, next);
    return next.attempts <= limit;
  }

  function sameSecret(a, b) {
    return crypto.timingSafeEqual(Buffer.from(digestToken(a)), Buffer.from(digestToken(b)));
  }

  async function deliverEmail(message) {
    if (typeof opts.emailSender === "function") {
      await opts.emailSender(message);
      return;
    }
    if (!env.EMAIL_DELIVERY_URL || !env.EMAIL_DELIVERY_TOKEN) {
      const error = new Error("Email delivery is not configured for this site.");
      error.status = 503;
      throw error;
    }
    const response = await fetchImpl(env.EMAIL_DELIVERY_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + env.EMAIL_DELIVERY_TOKEN
      },
      body: JSON.stringify(message)
    });
    if (!response.ok) {
      console.error("Email delivery service returned status", response.status);
      const error = new Error("The email could not be sent. Try again later.");
      error.status = 502;
      throw error;
    }
  }

  function hasEmailDelivery() {
    return typeof opts.emailSender === "function" || !!(env.EMAIL_DELIVERY_URL && env.EMAIL_DELIVERY_TOKEN);
  }

  function serveFile(req, res, file, cacheControl) {
    fs.readFile(file, (err, buf) => {
      if (err) {
        if (err.code !== "ENOENT") { console.error("Unable to read a dashboard file:", err.message); }
        res.writeHead(err.code === "ENOENT" ? 404 : 500, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        res.end(err.code === "ENOENT" ? "Not found" : "Unable to read file.");
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        "content-type": MIME[ext] || "application/octet-stream",
        "cache-control": cacheControl || "no-store"
      });
      res.end(req.method === "HEAD" ? undefined : buf);
    });
  }

  function tenantDataDir(userId) {
    return userId === OWNER_ID ? dataDir : path.join(dataDir, "users", userId);
  }

  function initializeTenantData(userId) {
    if (userId === OWNER_ID) { return dataDir; }
    const targetDir = tenantDataDir(userId);
    fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    const portfolioPath = path.join(targetDir, "portfolio.json");
    if (!fs.existsSync(portfolioPath)) {
      const portfolio = {
        account: { name: "My portfolio", exchange: "Nairobi Securities Exchange (NSE)", currency: "KES", cash: 0 },
        assumptions: {
          exitFeePct: 1.6, withholdingTaxPct: 5, scenarioMonths: 6, includeDividends: true,
          shocks: { bear: {}, base: {}, bull: {} }
        },
        trades: [], unfilledOrders: [], unreconciled: [], openItems: [], appSnapshots: [],
        orderBook: { ticker: "", capturedAt: "", last: 0, bids: [], offers: [] }
      };
      fs.writeFileSync(portfolioPath, JSON.stringify(portfolio), { mode: 0o600, flag: "wx" });
      fs.chmodSync(portfolioPath, 0o600);
    }
    const pricesPath = path.join(targetDir, "prices.json");
    if (!fs.existsSync(pricesPath)) {
      const prices = JSON.parse(fs.readFileSync(path.join(sourceDataDir, "prices.json"), "utf8"));
      prices.watch = {};
      prices.snapshots = [{ date: new Date().toISOString().slice(0, 10), label: "No account prices yet", source: "Shared market reference data", quotes: {} }];
      fs.writeFileSync(pricesPath, JSON.stringify(prices), { mode: 0o600, flag: "wx" });
      fs.chmodSync(pricesPath, 0o600);
    }
    return targetDir;
  }

  function readTenantPortfolio(userId) {
    const file = path.join(initializeTenantData(userId), "portfolio.json");
    const portfolio = JSON.parse(fs.readFileSync(file, "utf8"));
    if (mpesaImport.ensureImportGenerations(portfolio)) { writeTenantPortfolio(userId, portfolio); }
    return portfolio;
  }

  function writeTenantPortfolio(userId, portfolio) {
    const file = path.join(initializeTenantData(userId), "portfolio.json");
    const tmp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(portfolio), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
  }

  function writeTenantPrices(userId, prices) {
    const file = path.join(initializeTenantData(userId), "prices.json");
    const tmp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(prices), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
  }

  function serveStatic(req, res, pathname, userId) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); }
    catch (_) { res.writeHead(400); res.end("Invalid path"); return; }
    let root = publicDir;
    let rel = decoded;
    if (decoded.startsWith("/data/")) {
      root = initializeTenantData(userId);
      rel = decoded.slice("/data/".length);
      if (rel !== "portfolio.json" && rel !== "prices.json") { res.writeHead(404); res.end("Not found"); return; }
    } else {
      if (decoded === "/") { rel = "/index.html"; }
      if (decoded === "/manage") { rel = "/manage.html"; }
    }
    const file = path.resolve(root, rel.startsWith("/") ? "." + rel : rel);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
    serveFile(req, res, file);
  }

  async function handleAuth(req, res, url) {
    const pathname = url.pathname;
    if (!hostAllowed(req)) { return sendJson(res, 403, { error: "Request host not allowed." }); }
    const publicPostRoutes = [
      "/auth/login/options", "/auth/login/verify", "/auth/register/options", "/auth/register/verify",
      "/auth/logout", "/auth/signup", "/auth/signup/verify", "/auth/invites/accept", "/auth/recovery/request", "/auth/recovery/verify",
      "/auth/email/claim/verify"
    ];
    if (req.method === "POST" && !publicPostRoutes.includes(pathname) && pathname !== "/auth/invites"
      && pathname !== "/auth/invites/email" && pathname !== "/auth/credentials/revoke" && pathname !== "/auth/email/claim") {
      return sendJson(res, 404, { error: "Unknown authentication endpoint." });
    }
    if (req.method === "POST" && !checkOrigin(req, res)) { return; }
    const state = readState();
    if (pathname === "/auth/status" && (req.method === "GET" || req.method === "HEAD")) {
      const ownerCredentials = state.credentials.filter((credential) => credential.userId === OWNER_ID);
      return sendJson(res, 200, { hasCredentials: ownerCredentials.length > 0, emailAvailable: hasEmailDelivery(), setupAvailable: !!setupToken && ownerCredentials.length === 0 });
    }
    if (pathname === "/auth/signup" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const signupState = readState();
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !displayName) {
        return sendJson(res, 400, { error: "Enter a valid email address and name." });
      }
      if (!hasEmailDelivery()) { return sendJson(res, 503, { error: "Email delivery is not configured for this site." }); }
      if (!consumeEmailQuota("signup-email", email, 3)
        || !consumeEmailQuota("signup-ip", req.socket.remoteAddress || "unknown", 20)) {
        return sendJson(res, 429, { error: "Too many email requests. Try again later." });
      }
      signupState.emailTokens = signupState.emailTokens.filter((item) => item.expiresAt > Date.now());
      const existing = signupState.users.find((user) => user.email === email);
      if (existing && existing.status !== "pending") { return sendJson(res, 200, { ok: true }); }
      const id = existing ? existing.id : crypto.randomBytes(32).toString("base64url");
      const rawToken = crypto.randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + INVITE_TTL_MS;
      if (existing) {
        existing.displayName = displayName;
        signupState.emailTokens = signupState.emailTokens.filter((item) => item.userId !== id || item.purpose !== "verify");
      } else {
        signupState.users.push({ id, email, displayName, status: "pending", createdAt: new Date().toISOString(), legacy: false });
      }
      signupState.emailTokens.push({ hash: digestToken(rawToken), purpose: "verify", userId: id, email, displayName, expiresAt, createdAt: Date.now() });
      writeState(signupState);
      try {
        const link = new URL("/login#verify=" + encodeURIComponent(rawToken), originFor(req)).toString();
        await deliverEmail({ to: email, subject: "Verify your Ziidi Assist account", text: "Verify your email and create a Ziidi Assist passkey: " + link });
      } catch {
        try {
          const latest = readState();
          latest.emailTokens = latest.emailTokens.filter((item) => item.hash !== digestToken(rawToken));
          if (!existing && !latest.emailTokens.some((item) => item.userId === id && item.purpose === "verify")) {
            latest.users = latest.users.filter((user) => user.id !== id || user.status !== "pending");
          }
          writeState(latest);
        } catch {
          console.error("Signup verification cleanup failed after email delivery failure.");
        }
        console.error("Signup verification email delivery failed.");
      }
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/signup/verify" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const latest = readState();
      const index = latest.emailTokens.findIndex((item) => item.hash === digestToken(body.token) && item.purpose === "verify" && item.expiresAt > Date.now());
      if (index < 0) { return sendJson(res, 400, { error: "The verification link is invalid or expired." }); }
      const action = latest.emailTokens.splice(index, 1)[0];
      const user = latest.users.find((item) => item.id === action.userId && item.status === "pending");
      if (!user) { return sendJson(res, 400, { error: "The verification link is invalid or expired." }); }
      user.status = "active";
      user.emailVerifiedAt = new Date().toISOString();
      const enrollmentToken = crypto.randomBytes(32).toString("base64url");
      latest.emailTokens.push({
        hash: digestToken(enrollmentToken), purpose: "enroll", userId: user.id, email: user.email,
        expiresAt: Date.now() + 15 * 60 * 1000, createdAt: Date.now()
      });
      writeState(latest);
      return sendJson(res, 200, { enrollmentToken });
    }
    if (pathname === "/auth/invites/accept" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const latest = readState();
      const index = latest.emailTokens.findIndex((item) => item.hash === digestToken(body.token) && item.purpose === "invite" && item.expiresAt > Date.now());
      if (index < 0) { return sendJson(res, 400, { error: "The invitation is invalid or expired." }); }
      const invite = latest.emailTokens[index];
      if (latest.users.some((user) => user.email === invite.email)) { return sendJson(res, 409, { error: "An account already uses this email address." }); }
      const user = {
        id: crypto.randomBytes(32).toString("base64url"), email: invite.email,
        displayName: invite.email.split("@")[0].slice(0, 80), status: "active",
        createdAt: new Date().toISOString(), emailVerifiedAt: new Date().toISOString(), legacy: false
      };
      latest.users.push(user);
      latest.emailTokens.splice(index, 1);
      const enrollmentToken = crypto.randomBytes(32).toString("base64url");
      latest.emailTokens.push({
        hash: digestToken(enrollmentToken), purpose: "enroll", userId: user.id, email: user.email,
        expiresAt: Date.now() + 15 * 60 * 1000, createdAt: Date.now()
      });
      writeState(latest);
      return sendJson(res, 200, { enrollmentToken });
    }
    if (pathname === "/auth/recovery/request" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!hasEmailDelivery()) { return sendJson(res, 503, { error: "Email delivery is not configured for this site." }); }
      const allowed = consumeEmailQuota("recovery-email", email, 3)
        && consumeEmailQuota("recovery-ip", req.socket.remoteAddress || "unknown", 20);
      const latest = readState();
      const user = latest.users.find((item) => item.email === email && item.status === "active");
      if (user && allowed) {
        const rawToken = crypto.randomBytes(32).toString("base64url");
        latest.emailTokens.push({
          hash: digestToken(rawToken), purpose: "recover", userId: user.id, email,
          expiresAt: Date.now() + 30 * 60 * 1000, createdAt: Date.now()
        });
        writeState(latest);
        try {
          const link = new URL("/login#recover=" + encodeURIComponent(rawToken), originFor(req)).toString();
          await deliverEmail({ to: email, subject: "Recover your Ziidi Assist account", text: "Use this link to register a replacement Ziidi Assist passkey: " + link });
        } catch {
          try {
            const current = readState();
            current.emailTokens = current.emailTokens.filter((item) => item.hash !== digestToken(rawToken));
            writeState(current);
          } catch {
            console.error("Recovery token cleanup failed after email delivery failure.");
          }
          console.error("Recovery email delivery failed.");
        }
      }
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/recovery/verify" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const latest = readState();
      const index = latest.emailTokens.findIndex((item) => item.hash === digestToken(body.token) && item.purpose === "recover" && item.expiresAt > Date.now());
      if (index < 0) { return sendJson(res, 400, { error: "The recovery link is invalid or expired." }); }
      const action = latest.emailTokens[index];
      if (latest.users.find((user) => user.id === action.userId)?.status !== "active") {
        return sendJson(res, 400, { error: "The recovery link is invalid or expired." });
      }
      latest.emailTokens.splice(index, 1);
      const enrollmentToken = crypto.randomBytes(32).toString("base64url");
      latest.emailTokens.push({
        hash: digestToken(enrollmentToken), purpose: "recover-enroll", userId: action.userId, email: action.email,
        expiresAt: Date.now() + 15 * 60 * 1000, createdAt: Date.now()
      });
      writeState(latest);
      return sendJson(res, 200, { enrollmentToken, recovery: true });
    }
    if (pathname === "/auth/email/claim/verify" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const latest = readState();
      const index = latest.emailTokens.findIndex((item) => item.hash === digestToken(body.token) && item.purpose === "claim-email" && item.expiresAt > Date.now());
      if (index < 0) { return sendJson(res, 400, { error: "The email claim is invalid or expired." }); }
      const action = latest.emailTokens.splice(index, 1)[0];
      const user = latest.users.find((item) => item.id === action.userId);
      if (!user) { return sendJson(res, 400, { error: "The email claim is invalid or expired." }); }
      if (user.status !== "active") { return sendJson(res, 403, { error: "This account is not active." }); }
      if (latest.users.some((item) => item.email === action.email && item.id !== action.userId)) {
        return sendJson(res, 409, { error: "This email address is already linked to another account." });
      }
      user.email = action.email;
      user.emailVerifiedAt = new Date().toISOString();
      writeState(latest);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/register/options" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const registrationState = readState();
      cleanInvites(registrationState);
      let userId = OWNER_ID;
      let kind = "";
      let tokenHash = "";
      const isRecovery = typeof body.recoveryToken === "string" && !!body.recoveryToken;
      const enrollmentInput = isRecovery ? body.recoveryToken : body.enrollmentToken;
      if (typeof enrollmentInput === "string" && enrollmentInput) {
        const enrollmentPurpose = isRecovery ? "recover-enroll" : "enroll";
        const enrollment = registrationState.emailTokens.find((item) => item.hash === digestToken(enrollmentInput)
          && item.purpose === enrollmentPurpose && item.expiresAt > Date.now());
        if (!enrollment) { return sendJson(res, 403, { error: "The account verification or recovery has expired. Start again." }); }
        tokenHash = enrollment.hash;
        userId = enrollment.userId;
        kind = isRecovery ? "recover" : "enroll";
      } else if (typeof body.inviteToken === "string" && body.inviteToken) {
        tokenHash = digestToken(body.inviteToken);
        const invite = registrationState.invites.find((item) => item.hash === tokenHash && item.expiresAt > Date.now());
        if (!invite) { return sendJson(res, 403, { error: "The invitation is invalid or expired." }); }
        userId = invite.userId;
        kind = "invite";
      }
      const userCredentials = registrationState.credentials.filter((item) => item.userId === userId);
      if (kind !== "recover" && userCredentials.length >= MAX_PASSKEYS) {
        return sendJson(res, 409, { error: "This account already has the maximum number of passkeys." });
      }
      if (!kind && userCredentials.length === 0) {
        if (!setupToken) { return sendJson(res, 503, { error: "Passkey setup is not configured." }); }
        if (!sameSecret(body.setupToken, setupToken)) { return sendJson(res, 403, { error: "The setup token is invalid." }); }
        kind = "setup";
      } else if (!kind) {
        return sendJson(res, 403, { error: "A valid passkey invitation is required." });
      }
      const user = registrationState.users.find((item) => item.id === userId && item.status === "active");
      if (!user) { return sendJson(res, 403, { error: "This account is not active." }); }
      const rpID = new URL(originFor(req)).hostname;
      const options = await webauthn.generateRegistrationOptions({
        rpName: "Ziidi Assist",
        rpID,
        userID: Buffer.from(userId),
        userName: user.email || "owner",
        userDisplayName: user.displayName,
        attestationType: "none",
        excludeCredentials: userCredentials.map((credential) => ({ id: credential.id, transports: credential.transports })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" }
      });
      const attemptId = makeChallenge(req, "registration", { kind, tokenHash, userId }, options.challenge);
      return sendJson(res, 200, { attemptId, options });
    }
    if (pathname === "/auth/register/verify" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const attempt = challenges.get(body.attemptId);
      challenges.delete(body.attemptId);
      if (!attempt || attempt.type !== "registration" || attempt.expiresAt <= Date.now() || attempt.origin !== originFor(req)) {
        return sendJson(res, 400, { error: "The passkey registration expired. Start again." });
      }
      let verification;
      try {
        verification = await webauthn.verifyRegistrationResponse({
          response: body.response,
          expectedChallenge: attempt.challenge,
          expectedOrigin: attempt.origin,
          expectedRPID: attempt.rpID,
          requireUserVerification: true
        });
      } catch (e) {
        console.error("Passkey registration verification failed:", e.message);
        return sendJson(res, 400, { error: "Passkey registration could not be verified." });
      }
      if (!verification.verified || !verification.registrationInfo.userVerified) {
        return sendJson(res, 400, { error: "Passkey registration could not be verified." });
      }
      const credential = verification.registrationInfo.credential;
      const latest = readState();
      const currentUser = latest.users.find((item) => item.id === attempt.userId);
      if (!currentUser || currentUser.status !== "active") {
        return sendJson(res, 403, { error: "This account is not active." });
      }
      const userCredentials = latest.credentials.filter((item) => item.userId === attempt.userId);
      if (latest.credentials.some((item) => item.id === credential.id)
        || (userCredentials.length >= MAX_PASSKEYS && attempt.kind !== "recover")) {
        return sendJson(res, 409, { error: "This passkey cannot be added to the account." });
      }
      cleanInvites(latest);
      if (attempt.kind === "setup") {
        if (userCredentials.length || !setupToken) { return sendJson(res, 409, { error: "Initial passkey setup has already been completed." }); }
      } else if (attempt.kind === "invite") {
        const index = latest.invites.findIndex((invite) => invite.hash === attempt.tokenHash
          && invite.userId === attempt.userId && invite.expiresAt > Date.now());
        if (index < 0) { return sendJson(res, 403, { error: "The invitation is invalid or expired." }); }
        latest.invites.splice(index, 1);
      } else if (attempt.kind === "enroll" || attempt.kind === "recover") {
        const enrollmentPurpose = attempt.kind === "recover" ? "recover-enroll" : "enroll";
        const index = latest.emailTokens.findIndex((item) => item.hash === attempt.tokenHash && item.userId === attempt.userId
          && item.purpose === enrollmentPurpose && item.expiresAt > Date.now());
        if (index < 0) { return sendJson(res, 403, { error: "The account verification or recovery has expired. Start again." }); }
        if (attempt.kind === "enroll" && userCredentials.length > 0) {
          return sendJson(res, 409, { error: "This passkey cannot be added to the account." });
        }
        latest.emailTokens.splice(index, 1);
      }
      const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) : "";
      latest.credentials.push({
        id: credential.id,
        userId: attempt.userId,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: Array.isArray(body.response.response && body.response.response.transports) ? body.response.response.transports : [],
        label: label || (attempt.kind === "setup" ? "Owner passkey" : "Passkey"),
        createdAt: new Date().toISOString(),
        deviceType: verification.registrationInfo.credentialDeviceType,
        backedUp: verification.registrationInfo.credentialBackedUp
      });
      if (attempt.kind === "recover") {
        latest.invites = latest.invites.filter((item) => item.userId !== attempt.userId);
        latest.credentials = latest.credentials.filter((item) => item.userId !== attempt.userId || item.id === credential.id);
        latest.emailTokens = latest.emailTokens.filter((item) => item.userId !== attempt.userId
          || !["recover", "recover-enroll", "enroll"].includes(item.purpose));
        for (const [id, session] of sessions) { if (session.userId === attempt.userId) { sessions.delete(id); } }
      }
      writeState(latest);
      addSession(req, res, attempt.userId, credential.id);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/login/options" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const loginState = readState();
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (body.discoverable === true) {
        const options = await webauthn.generateAuthenticationOptions({
          rpID: new URL(originFor(req)).hostname, userVerification: "required"
        });
        const attemptId = makeChallenge(req, "authentication", { discoverable: true }, options.challenge);
        return sendJson(res, 200, { attemptId, options });
      }
      const user = email
        ? loginState.users.find((item) => item.email === email)
        : loginState.users.find((item) => item.id === OWNER_ID);
      const unavailable = { error: "Unable to start sign-in. If you have an account, request a recovery link." };
      if (!user || user.status !== "active") { return sendJson(res, 401, unavailable); }
      const credentials = loginState.credentials.filter((item) => item.userId === user.id);
      if (!credentials.length) { return sendJson(res, 401, unavailable); }
      const options = await webauthn.generateAuthenticationOptions({
        rpID: new URL(originFor(req)).hostname,
        allowCredentials: credentials.map((credential) => ({ id: credential.id, transports: credential.transports })),
        userVerification: "required"
      });
      const attemptId = makeChallenge(req, "authentication", { userId: user.id }, options.challenge);
      return sendJson(res, 200, { attemptId, options });
    }
    if (pathname === "/auth/login/verify" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const attempt = challenges.get(body.attemptId);
      challenges.delete(body.attemptId);
      if (!attempt || attempt.type !== "authentication" || attempt.expiresAt <= Date.now() || attempt.origin !== originFor(req)) {
        return sendJson(res, 400, { error: "The sign-in attempt expired. Try again." });
      }
      const presentedId = body.response && body.response.id;
      if (typeof presentedId !== "string") { return sendJson(res, 400, { error: "Missing passkey response." }); }
      const loginState = readState();
      let credential = loginState.credentials.find((item) => item.id === presentedId && (attempt.discoverable || item.userId === attempt.userId));
      if (attempt.discoverable && credential && body.response.response?.userHandle !== Buffer.from(credential.userId).toString("base64url")) {
        return sendJson(res, 401, { error: "Use account-specific sign-in for this passkey." });
      }
      if (!credential) { return sendJson(res, 401, { error: "This passkey is not registered." }); }
      let verification;
      try {
        verification = await webauthn.verifyAuthenticationResponse({
          response: body.response,
          expectedChallenge: attempt.challenge,
          expectedOrigin: attempt.origin,
          expectedRPID: attempt.rpID,
          credential: {
            id: credential.id,
            publicKey: Buffer.from(credential.publicKey, "base64url"),
            counter: credential.counter,
            transports: credential.transports
          },
          requireUserVerification: true
        });
      } catch (e) {
        console.error("Passkey sign-in verification failed:", e.message);
        return sendJson(res, 401, { error: "Passkey sign-in could not be verified." });
      }
      if (!verification.verified || !verification.authenticationInfo.userVerified) {
        return sendJson(res, 401, { error: "Passkey sign-in could not be verified." });
      }
      const userId = credential.userId;
      const previousCounter = credential.counter;
      const latest = readState();
      if (!latest.users.some((user) => user.id === userId && user.status === "active")) {
        return sendJson(res, 401, { error: "This account is unavailable." });
      }
      credential = latest.credentials.find((item) => item.id === presentedId && item.userId === userId && item.counter === previousCounter);
      if (!credential) { return sendJson(res, 401, { error: "This passkey is no longer registered." }); }
      credential.counter = verification.authenticationInfo.newCounter;
      writeState(latest);
      addSession(req, res, userId, credential.id);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/logout" && req.method === "POST") {
      if (!requireSession(req, res, state)) { return; }
      sessions.delete(sessionId(req));
      clearSessionCookie(req, res);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/credentials" && (req.method === "GET" || req.method === "HEAD")) {
      const currentSession = getSession(req, state);
      if (!currentSession) { return sendJson(res, 401, { error: "Sign in with a passkey to continue." }); }
      return sendJson(res, 200, {
        emailAvailable: hasEmailDelivery(),
        credentials: state.credentials.filter((credential) => credential.userId === currentSession.userId)
          .map(({ id, label, createdAt, deviceType, backedUp }) => ({ id, label, createdAt, deviceType, backedUp }))
      });
    }
    const currentSession = requireSession(req, res, state);
    if (!currentSession) { return; }
    if (pathname === "/auth/credentials/revoke" && req.method === "POST") {
      const body = await readJson(req);
      const latest = readState();
      const userCredentials = latest.credentials.filter((credential) => credential.userId === currentSession.userId);
      const index = latest.credentials.findIndex((credential) => credential.id === body.id && credential.userId === currentSession.userId);
      if (index < 0) { return sendJson(res, 404, { error: "Passkey not found." }); }
      if (userCredentials.length === 1) { return sendJson(res, 409, { error: "The last passkey cannot be revoked. Add another first." }); }
      const [revoked] = latest.credentials.splice(index, 1);
      for (const [id, session] of sessions) {
        if (session.userId === currentSession.userId && session.credentialId === revoked.id) { sessions.delete(id); }
      }
      writeState(latest);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/invites" && req.method === "POST") {
      const userCredentials = state.credentials.filter((credential) => credential.userId === currentSession.userId);
      if (userCredentials.length >= MAX_PASSKEYS) { return sendJson(res, 409, { error: "This account already has two passkeys." }); }
      const token = crypto.randomBytes(32).toString("base64url");
      cleanInvites(state);
      state.invites = state.invites.filter((invite) => invite.userId !== currentSession.userId);
      state.invites.push({ hash: digestToken(token), userId: currentSession.userId, expiresAt: Date.now() + INVITE_TTL_MS });
      writeState(state);
      return sendJson(res, 200, { token, expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() });
    }
    if (pathname === "/auth/invites/email" && req.method === "POST") {
      const body = await readJson(req);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return sendJson(res, 400, { error: "Enter a valid email address." });
      }
      if (!hasEmailDelivery()) { return sendJson(res, 503, { error: "Email delivery is not configured for this site." }); }
      if (!consumeEmailQuota("invite-email", email, 3)
        || !consumeEmailQuota("invite-ip", req.socket.remoteAddress || "unknown", 20)) {
        return sendJson(res, 429, { error: "Too many email requests. Try again later." });
      }
      const inviteState = readState();
      if (inviteState.users.some((user) => user.email === email)) { return sendJson(res, 409, { error: "An account already uses this email address." }); }
      const rawToken = crypto.randomBytes(32).toString("base64url");
      inviteState.emailTokens.push({
        hash: digestToken(rawToken), purpose: "invite", userId: currentSession.userId, email,
        expiresAt: Date.now() + INVITE_TTL_MS, createdAt: Date.now()
      });
      writeState(inviteState);
      try {
        const link = new URL("/login#account-invite=" + encodeURIComponent(rawToken), originFor(req)).toString();
        await deliverEmail({ to: email, subject: "Invitation to Ziidi Assist", text: "Create your private Ziidi Assist account: " + link });
      } catch (error) {
        const latest = readState();
        latest.emailTokens = latest.emailTokens.filter((item) => item.hash !== digestToken(rawToken));
        writeState(latest);
        throw error;
      }
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/email/claim" && req.method === "POST") {
      const body = await readJson(req);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return sendJson(res, 400, { error: "Enter a valid email address." });
      }
      if (!hasEmailDelivery()) { return sendJson(res, 503, { error: "Email delivery is not configured for this site." }); }
      if (!consumeEmailQuota("claim-email", email, 3)
        || !consumeEmailQuota("claim-ip", req.socket.remoteAddress || "unknown", 20)) {
        return sendJson(res, 429, { error: "Too many email requests. Try again later." });
      }
      const latest = readState();
      if (latest.users.some((user) => user.email === email && user.id !== currentSession.userId)) {
        return sendJson(res, 409, { error: "This email address is already linked to another account." });
      }
      const rawToken = crypto.randomBytes(32).toString("base64url");
      latest.emailTokens.push({
        hash: digestToken(rawToken), purpose: "claim-email", userId: currentSession.userId, email,
        expiresAt: Date.now() + INVITE_TTL_MS, createdAt: Date.now()
      });
      writeState(latest);
      try {
        const link = new URL("/login#claim=" + encodeURIComponent(rawToken), originFor(req)).toString();
        await deliverEmail({ to: email, subject: "Confirm your Ziidi Assist email", text: "Confirm this email address for your Ziidi Assist account: " + link });
      } catch (error) {
        const current = readState();
        current.emailTokens = current.emailTokens.filter((item) => item.hash !== digestToken(rawToken));
        writeState(current);
        throw error;
      }
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { error: "Unknown authentication endpoint." });
  }

  const privateDocumentStorage = documentStorage.createDocumentStorage({ backend: "memory" });
  const privateDocumentDb = createPrivateDocumentDb();

  const server = http.createServer(async (req, res) => {
    try {
      setSecurityHeaders(req, res);
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/healthz" && (req.method === "GET" || req.method === "HEAD")) {
        return sendJson(res, 200, { ok: true });
      }
      if (url.pathname === "/login" && (req.method === "GET" || req.method === "HEAD")) {
        return serveFile(req, res, path.join(publicDir, "login.html"));
      }
      if (url.pathname === "/auth.js" && (req.method === "GET" || req.method === "HEAD")) {
        return serveFile(req, res, path.join(publicDir, "auth.js"));
      }
      if (PUBLIC_PWA_ASSETS.has(url.pathname) && (req.method === "GET" || req.method === "HEAD")) {
        return serveFile(req, res, path.join(publicDir, url.pathname), "public, max-age=3600");
      }
      if (url.pathname.startsWith("/auth/")) {
        return await handleAuth(req, res, url);
      }
      if (url.pathname.startsWith("/api/")) {
        const current = getSession(req);
        if (!current) { return sendJson(res, 401, { error: "Sign in with a passkey to continue." }); }
        if (!hostAllowed(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
        if (url.pathname === "/api/health" && req.method === "GET") {
          const marketStatus = marketData.status(env);
          return sendJson(res, 200, {
            ai: false, assistance: "on-device",
            refresh: marketStatus.available, marketData: marketStatus
          });
        }
        if (url.pathname === documentStorage.privateBasePath() || url.pathname.startsWith(documentStorage.privateBasePath() + "/")) {
          if ((req.method === "POST" || req.method === "DELETE") && !trusted(req)) {
            return sendJson(res, 403, { error: "Request origin not allowed." });
          }
          if (env.NODE_ENV === "production") {
            return sendJson(res, 503, { error: "Private document storage is unavailable on this Node deployment." });
          }
          const result = await documentStorage.handlePrivateDocuments({
            method: req.method,
            url,
            body: req.method === "POST" ? await readJson(req, MAX_PRIVATE_DOCUMENT_BYTES) : null,
            session: current,
            db: privateDocumentDb,
            storage: await privateDocumentStorage
          });
          return sendJson(res, result.status, result.body);
        }
        const shellAlpha = req.method === "GET" && url.pathname.startsWith(researchShell.researchPrefix + "/")
          && url.pathname !== researchShell.researchLibraryPath && url.pathname.slice(researchShell.researchPrefix.length + 1).length > 0;
        if (url.pathname === researchShell.researchEditionPath || url.pathname === researchShell.researchLibraryPath || url.pathname === researchShell.documentSearchPath || shellAlpha) {
          const result = await researchShell.handle({ path: url.pathname, method: req.method, url, userId: current.userId, publicOnly: true, trusted: trusted(req), vectorAdapter: opts.vectorAdapter, researchHandler: research.handle, researchOptions: { load: () => { const directory = initializeTenantData(current.userId); const prices = JSON.parse(fs.readFileSync(path.join(directory, "prices.json"), "utf8")); return { portfolio: readTenantPortfolio(current.userId), prices }; } } });
          if (result) { return sendJson(res, result.status, result.body, result.headers); }
        }
        if (url.pathname === documentDesk.prefix || url.pathname.startsWith(documentDesk.prefix + "/")
          || url.pathname === documentDesk.briefingPrefix || url.pathname.startsWith(documentDesk.briefingPrefix + "/")
          || url.pathname === documentDesk.comparisonPrefix) {
          const fixture = documentDeskFixture || JSON.parse(fs.readFileSync(path.join(publicDir, "data", "document-desk.json"), "utf8"));
          const result = documentDesk.handle({ path: url.pathname, method: req.method, data: fixture, url });
          return sendJson(res, result.status, result.body);
        }
        if (url.pathname.startsWith(ledger.prefix + "/")) {
          const result = await ledger.handle({
            url, method: req.method, trusted: trusted(req), readBody: () => readJson(req,32768),
            loadPortfolio: () => readTenantPortfolio(current.userId),
            loadPrices: () => JSON.parse(fs.readFileSync(path.join(initializeTenantData(current.userId),"prices.json"),"utf8")),
            writeEntry: entry => {
              const portfolio = readTenantPortfolio(current.userId);
              const applied = ledger.append(portfolio,entry);
              if (applied.created) writeTenantPortfolio(current.userId,portfolio);
              return applied;
            }
          });
          return sendJson(res,result.status,result.body);
        }
        if (url.pathname === research.prefix || url.pathname.startsWith(research.prefix + "/")) {
          const report = await research.handle({
            path: url.pathname, method: req.method, trusted: trusted(req),
            readBody: () => readJson(req, 4096),
            load: () => {
              const directory = initializeTenantData(current.userId);
              const prices = JSON.parse(fs.readFileSync(path.join(directory, "prices.json"), "utf8"));
              return { portfolio: readTenantPortfolio(current.userId), prices };
            }
          });
          return sendJson(res, 200, report);
        }
        if (url.pathname === "/api/refresh" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          const accountDir = initializeTenantData(current.userId);
          const result = await marketData.refresh({
            env, userId: current.userId, cacheStore: createNodeMarketCache(dataDir),
            readPrices: () => JSON.parse(fs.readFileSync(path.join(accountDir, "prices.json"), "utf8")),
            writePrices: (prices) => writeTenantPrices(current.userId, prices),
            fetchImpl
          });
          return sendJson(res, 200, result);
        }
        if (url.pathname === "/api/mpesa/preview" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          const body = await readJson(req, MAX_STATEMENT_BODY_SIZE);
          if (!body || typeof body !== "object" || Array.isArray(body)) { return sendJson(res, 400, { error: "Send a valid CSV preview request." }); }
          const transactions = mpesaImport.parseCsv(body.csv);
          const portfolio = readTenantPortfolio(current.userId);
          const existing = new Map((portfolio.mpesaImports || []).map((item) => [item.id, item]));
          const duplicateIds = [];
          for (const transaction of transactions) {
            const previous = existing.get(transaction.id);
            if (previous && !mpesaImport.sameTransaction(previous, transaction)) {
              return sendJson(res, 409, { error: "An imported transaction ID already exists with different details. Check the statement before importing." });
            }
            if (previous) { duplicateIds.push(transaction.id); }
          }
          return sendJson(res, 200, { transactions, duplicateIds });
        }
        if (url.pathname === "/api/mpesa/import" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          const body = await readJson(req, MAX_STATEMENT_BODY_SIZE);
          if (!body || typeof body !== "object" || Array.isArray(body)) { return sendJson(res, 400, { error: "Send a valid statement import request." }); }
          if (body.consent !== true) { return sendJson(res, 400, { error: "Confirm that you chose this statement and want to store it in your private account." }); }
          const transactions = mpesaImport.parseCsv(body.csv);
          const portfolio = readTenantPortfolio(current.userId);
          const result = mpesaImport.importTransactions(portfolio, transactions, new Date().toISOString());
          if (result.imported) { writeTenantPortfolio(current.userId, portfolio); }
          return sendJson(res, 200, { ...result, portfolio });
        }
        if (url.pathname === "/api/mpesa/reconcile" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          const body = await readJson(req);
          if (!body || typeof body !== "object" || Array.isArray(body)) { return sendJson(res, 400, { error: "Send a valid reconciliation request." }); }
          if (body.confirm !== true) { return sendJson(res, 400, { error: "Confirm the selected mappings before updating your ledger." }); }
          const portfolio = readTenantPortfolio(current.userId);
          const prices = JSON.parse(fs.readFileSync(path.join(initializeTenantData(current.userId), "prices.json"), "utf8"));
          const result = mpesaImport.reconcile(portfolio, body.decisions, prices.stocks);
          writeTenantPortfolio(current.userId, portfolio);
          return sendJson(res, 200, { ...result, portfolio });
        }
        if (url.pathname === "/api/mpesa/delete" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          const body = await readJson(req);
          if (!body || typeof body !== "object" || Array.isArray(body)) { return sendJson(res, 400, { error: "Send a valid deletion request." }); }
          if (body.confirm !== true) { return sendJson(res, 400, { error: "Confirm deletion of imported statement data." }); }
          const portfolio = readTenantPortfolio(current.userId);
          const result = mpesaImport.deleteImports(portfolio);
          if (result.deleted) { writeTenantPortfolio(current.userId, portfolio); }
          return sendJson(res, 200, { ...result, portfolio });
        }
        if (url.pathname === "/api/insights" && req.method === "POST") {
          if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
          return sendJson(res, 410, { error: "Reload the dashboard to use free, on-device AI Assistance." });
        }
        return sendJson(res, 404, { error: "Unknown endpoint." });
      }
      if (req.method !== "GET" && req.method !== "HEAD") { return sendJson(res, 405, { error: "Method not allowed." }); }
      const current = requireSession(req, res);
      if (!current) { return; }
      if (!hostAllowed(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
      if (url.pathname === "/data/portfolio.json") {
        return sendJson(res, 200, readTenantPortfolio(current.userId), undefined, req.method === "HEAD");
      }
      return serveStatic(req, res, url.pathname, current.userId);
    } catch (e) {
      if (e.status) { return sendJson(res, e.status, { error: e.message }); }
      console.error("Dashboard request failed:", e.message);
      return sendJson(res, 500, { error: "The request could not be completed." });
    }
  });

  server.setAllowedHosts = (list) => { allowedHosts = list.map((host) => host.toLowerCase()); };
  return server;
}

module.exports = { createServer, loadEnv };

if (require.main === module) {
  loadEnv();
  const port = parseInt(process.env.PORT, 10) || 5173;
  const host = process.env.HOST || (process.env.RENDER_EXTERNAL_URL ? "0.0.0.0" : "127.0.0.1");
  const server = createServer();
  const configuredOrigin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || "";
  const originHost = configuredOrigin ? new URL(configuredOrigin).host : "";
  server.setAllowedHosts([originHost, process.env.RENDER_EXTERNAL_HOSTNAME, "localhost:" + port, "127.0.0.1:" + port, "[::1]:" + port, host + ":" + port].filter(Boolean));
  server.listen(port, host, () => {
    console.log(configuredOrigin ? "Ziidi Assist running at " + configuredOrigin : "Ziidi Assist running at http://localhost:" + port);
    console.log("Passkey login is enabled. Visit /login to sign in or complete the one-time setup.");
    console.log("Press Ctrl+C to stop.");
  });
}
