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
 * Serves the portfolio behind a single passkey-protected admin account.
 * Passkey credentials and refreshed data live in DATA_DIR, never in a public route.
 */
"use strict";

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
const { refresh } = require("./scripts/refresh-prices");
const { SYSTEM } = require("./public/js/ai.js");

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PASSKEYS = 2;
const MAX_BODY_SIZE = 200 * 1024;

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
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon"
};

function createServer(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const fetchImpl = opts.fetchImpl || fetch;
  const webauthn = opts.webauthn || {
    generateAuthenticationOptions, generateRegistrationOptions,
    verifyAuthenticationResponse, verifyRegistrationResponse
  };
  const publicDir = path.join(__dirname, "public");
  const sourceDataDir = path.join(publicDir, "data");
  const dataDir = path.resolve(opts.dataDir || env.DATA_DIR || path.join(__dirname, ".data"));
  const authFile = path.join(dataDir, "auth.json");
  const seedFile = path.join(dataDir, ".seed.json");
  const model = () => env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  const configuredOrigin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || "";
  const setupToken = env.AUTH_SETUP_TOKEN || "";
  const sessions = new Map();
  const challenges = new Map();
  let allowedHosts = [];

  if (env.NODE_ENV === "production" && (!configuredOrigin || new URL(configuredOrigin).protocol !== "https:")) {
    throw new Error("Set APP_ORIGIN to the site's HTTPS origin before starting in production.");
  }
  if (setupToken && setupToken.length < 32) {
    throw new Error("AUTH_SETUP_TOKEN must be at least 32 characters.");
  }

  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const seedHashes = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : {};
  for (const name of ["portfolio.json", "prices.json"]) {
    const source = path.join(sourceDataDir, name);
    const sourceHash = crypto.createHash("sha256").update(fs.readFileSync(source)).digest("hex");
    const target = path.join(dataDir, name);
    if (!fs.existsSync(target) || seedHashes[name] !== sourceHash) {
      fs.copyFileSync(source, target);
      seedHashes[name] = sourceHash;
    }
  }
  fs.writeFileSync(seedFile, JSON.stringify(seedHashes), { mode: 0o600 });

  function readState() {
    if (!fs.existsSync(authFile)) { return { credentials: [], invites: [] }; }
    const state = JSON.parse(fs.readFileSync(authFile, "utf8"));
    if (!state || !Array.isArray(state.credentials) || !Array.isArray(state.invites)) {
      throw new Error("Passkey storage is invalid; refusing to reset authentication data.");
    }
    return state;
  }

  function writeState(state) {
    const tmp = authFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, authFile);
    fs.chmodSync(authFile, 0o600);
  }

  function sendJson(res, status, body, headers) {
    res.writeHead(status, Object.assign({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }, headers || {}));
    res.end(JSON.stringify(body));
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > limit) {
          reject(Object.assign(new Error("Request is too large."), { status: 413 }));
          req.destroy();
        } else { chunks.push(chunk); }
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }

  async function readJson(req) {
    try { return JSON.parse(await readBody(req, MAX_BODY_SIZE)); }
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
    res.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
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

  function getSession(req) {
    const id = sessionId(req);
    const session = id && sessions.get(id);
    if (!session || session.expiresAt <= Date.now()) {
      if (id) { sessions.delete(id); }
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

  function addSession(req, res, credentialId) {
    const id = crypto.randomBytes(32).toString("base64url");
    sessions.set(id, { credentialId, expiresAt: Date.now() + SESSION_TTL_MS });
    setSessionCookie(req, res, id);
  }

  function requireSession(req, res) {
    if (getSession(req)) { return true; }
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
    for (const [id, item] of challenges) { if (item.expiresAt <= Date.now()) { challenges.delete(id); } }
    if (challenges.size >= 100) { throw Object.assign(new Error("Too many pending passkey attempts."), { status: 429 }); }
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

  function sameSecret(a, b) {
    return crypto.timingSafeEqual(Buffer.from(digestToken(a)), Buffer.from(digestToken(b)));
  }

  async function askClaude(question, context) {
    const key = env.ANTHROPIC_API_KEY;
    if (!key) { const e = new Error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env, add your key, and restart the server."); e.status = 503; throw e; }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 90000);
    try {
      const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: model(), max_tokens: 1000, system: SYSTEM,
          messages: [{ role: "user", content: "Portfolio data (JSON):\n" + context + "\n\nQuestion: " + question }]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = new Error((data.error && data.error.message) || ("The Anthropic API returned status " + res.status)); e.status = 502; throw e;
      }
      const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      return text || "The model returned no text.";
    } finally { clearTimeout(timer); }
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

  function serveStatic(req, res, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); }
    catch (_) { res.writeHead(400); res.end("Invalid path"); return; }
    let root = publicDir;
    let rel = decoded;
    if (decoded.startsWith("/data/")) {
      root = dataDir;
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
    const state = readState();
    if (pathname === "/auth/status" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(res, 200, { hasCredentials: state.credentials.length > 0, setupAvailable: !!setupToken && state.credentials.length === 0 });
    }
    if (pathname === "/auth/register/options" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      cleanInvites(state);
      if (state.credentials.length >= MAX_PASSKEYS) { return sendJson(res, 409, { error: "The admin account already has the maximum number of passkeys." }); }
      let kind;
      let inviteHash = "";
      if (!state.credentials.length) {
        if (!setupToken) { return sendJson(res, 503, { error: "Passkey setup is not configured." }); }
        if (!sameSecret(body.setupToken, setupToken)) { return sendJson(res, 403, { error: "The setup token is invalid." }); }
        kind = "setup";
      } else {
        inviteHash = digestToken(body.inviteToken);
        if (!state.invites.some((invite) => invite.hash === inviteHash && invite.expiresAt > Date.now())) {
          return sendJson(res, 403, { error: "The invitation is invalid or expired." });
        }
        kind = "invite";
      }
      const rpID = new URL(originFor(req)).hostname;
      const options = await webauthn.generateRegistrationOptions({
        rpName: "NSE Portfolio",
        rpID,
        userID: Buffer.from("nse-portfolio-admin"),
        userName: "admin",
        userDisplayName: "Admin",
        attestationType: "none",
        excludeCredentials: state.credentials.map((credential) => ({ id: credential.id, transports: credential.transports })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" }
      });
      const attemptId = makeChallenge(req, "registration", { kind, inviteHash }, options.challenge);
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
      if (latest.credentials.length >= MAX_PASSKEYS || latest.credentials.some((item) => item.id === credential.id)) {
        return sendJson(res, 409, { error: "This passkey cannot be added to the admin account." });
      }
      cleanInvites(latest);
      if (attempt.kind === "setup") {
        if (latest.credentials.length || !setupToken) { return sendJson(res, 409, { error: "Initial passkey setup has already been completed." }); }
      } else {
        const index = latest.invites.findIndex((invite) => invite.hash === attempt.inviteHash && invite.expiresAt > Date.now());
        if (index < 0) { return sendJson(res, 403, { error: "The invitation is invalid or expired." }); }
        latest.invites.splice(index, 1);
      }
      const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) : "";
      latest.credentials.push({
        id: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: Array.isArray(body.response.response && body.response.response.transports) ? body.response.response.transports : [],
        label: label || (attempt.kind === "setup" ? "Admin device" : "Affiliate device"),
        createdAt: new Date().toISOString(),
        deviceType: verification.registrationInfo.credentialDeviceType,
        backedUp: verification.registrationInfo.credentialBackedUp
      });
      writeState(latest);
      addSession(req, res, credential.id);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/login/options" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      if (!state.credentials.length) { return sendJson(res, 409, { error: "No admin passkey is registered yet." }); }
      const options = await webauthn.generateAuthenticationOptions({
        rpID: new URL(originFor(req)).hostname,
        allowCredentials: state.credentials.map((credential) => ({ id: credential.id, transports: credential.transports })),
        userVerification: "required"
      });
      const attemptId = makeChallenge(req, "authentication", {}, options.challenge);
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
      let credential = readState().credentials.find((item) => item.id === presentedId);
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
      const latest = readState();
      credential = latest.credentials.find((item) => item.id === presentedId);
      if (!credential) { return sendJson(res, 401, { error: "This passkey is no longer registered." }); }
      credential.counter = verification.authenticationInfo.newCounter;
      writeState(latest);
      addSession(req, res, credential.id);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/logout" && req.method === "POST") {
      if (!checkOrigin(req, res) || !requireSession(req, res)) { return; }
      sessions.delete(sessionId(req));
      clearSessionCookie(req, res);
      return sendJson(res, 200, { ok: true });
    }
    if (!requireSession(req, res)) { return; }
    if (pathname === "/auth/credentials" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(res, 200, {
        credentials: state.credentials.map(({ id, label, createdAt, deviceType, backedUp }) => ({ id, label, createdAt, deviceType, backedUp }))
      });
    }
    if (pathname === "/auth/credentials/revoke" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      const body = await readJson(req);
      const latest = readState();
      const index = latest.credentials.findIndex((credential) => credential.id === body.id);
      if (index < 0) { return sendJson(res, 404, { error: "Passkey not found." }); }
      if (latest.credentials.length === 1) { return sendJson(res, 409, { error: "The last passkey cannot be revoked. Add another first." }); }
      const [revoked] = latest.credentials.splice(index, 1);
      for (const [id, session] of sessions) { if (session.credentialId === revoked.id) { sessions.delete(id); } }
      writeState(latest);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/auth/invites" && req.method === "POST") {
      if (!checkOrigin(req, res)) { return; }
      if (state.credentials.length >= MAX_PASSKEYS) { return sendJson(res, 409, { error: "The admin account already has two passkeys." }); }
      const token = crypto.randomBytes(32).toString("base64url");
      cleanInvites(state);
      state.invites = [];
      state.invites.push({ hash: digestToken(token), expiresAt: Date.now() + INVITE_TTL_MS });
      writeState(state);
      return sendJson(res, 200, { token, expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() });
    }
    return sendJson(res, 404, { error: "Unknown authentication endpoint." });
  }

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
      if (url.pathname.startsWith("/auth/")) {
        return await handleAuth(req, res, url);
      }
      if (url.pathname.startsWith("/api/") && !requireSession(req, res)) { return; }
      if (url.pathname.startsWith("/api/") && !hostAllowed(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
      if (url.pathname === "/api/health" && req.method === "GET") {
        return sendJson(res, 200, { ai: !!env.ANTHROPIC_API_KEY, model: model(), refresh: true });
      }
      if (url.pathname === "/api/refresh" && req.method === "POST") {
        if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
        const out = await (opts.refreshImpl || refresh)({ dataDir });
        return sendJson(res, 200, { ok: true, report: out.report, prices: out.prices });
      }
      if (url.pathname === "/api/insights" && req.method === "POST") {
        if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
        const body = await readJson(req);
        const q = typeof body.question === "string" ? body.question.trim() : "";
        const c = typeof body.context === "string" ? body.context : "";
        if (!q || q.length > 1500 || c.length > 30000) { return sendJson(res, 400, { error: "The question is missing or too long." }); }
        const text = await askClaude(q, c);
        return sendJson(res, 200, { text });
      }
      if (url.pathname.startsWith("/api/")) { return sendJson(res, 404, { error: "Unknown endpoint." }); }
      if (req.method !== "GET" && req.method !== "HEAD") { return sendJson(res, 405, { error: "Method not allowed." }); }
      if (!requireSession(req, res)) { return; }
      if (!hostAllowed(req)) { return sendJson(res, 403, { error: "Request not allowed." }); }
      return serveStatic(req, res, url.pathname);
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
    console.log(configuredOrigin ? "NSE Portfolio Dashboard running at " + configuredOrigin : "NSE Portfolio Dashboard running at http://localhost:" + port);
    console.log("Passkey login is enabled. Visit /login to sign in or complete the one-time setup.");
    console.log("Press Ctrl+C to stop.");
  });
}
