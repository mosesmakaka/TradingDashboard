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
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from "@simplewebauthn/server";

const SESSION_TTL = 12 * 60 * 60 * 1000;
const CHALLENGE_TTL = 5 * 60 * 1000;
const INVITE_TTL = 24 * 60 * 60 * 1000;
const MAX_PASSKEYS = 2;
const MAX_BODY_SIZE = 200 * 1024;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
let bootstrapPromise;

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
  output.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  output.set("cache-control", "no-store");
  if (new URL(request.url).protocol === "https:") { output.set("strict-transport-security", "max-age=31536000; includeSubDomains"); }
  return output;
}

function withSecurityHeaders(request, response) {
  const headers = secureHeaders(request, response.headers);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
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

async function bodyJson(request) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_SIZE) { throw Object.assign(new Error("Request is too large."), { status: 413 }); }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_SIZE) { throw Object.assign(new Error("Request is too large."), { status: 413 }); }
  try { return JSON.parse(text); }
  catch (_) { throw Object.assign(new Error("Send a valid JSON request."), { status: 400 }); }
}

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !!origin && origin === new URL(request.url).origin;
}

function db(env, sql, ...values) {
  return env.DB.prepare(sql).bind(...values);
}

async function seedData(env, request) {
  const names = ["portfolio", "prices"];
  for (const name of names) {
    const asset = await env.ASSETS.fetch(new Request(new URL("/data/" + name + ".json", request.url)));
    if (!asset.ok) { throw new Error("Could not load the initial " + name + " data asset."); }
    const text = await asset.text();
    JSON.parse(text);
    const sourceHash = await digest(text);
    const old = await db(env, "SELECT value FROM app_meta WHERE key = ?", name + "_source_hash").first();
    if (!old || old.value !== sourceHash) {
      await db(env, "INSERT INTO dashboard_data (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", name, text).run();
      await db(env, "INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", name + "_source_hash", sourceHash).run();
    }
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

async function getData(env, key) {
  const row = await db(env, "SELECT value FROM dashboard_data WHERE key = ?", key).first();
  if (!row) { throw new Error("The private " + key + " data is not initialized."); }
  return JSON.parse(row.value);
}

async function putData(env, key, value) {
  await db(env, "INSERT INTO dashboard_data (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, JSON.stringify(value));
}

async function session(env, request) {
  const id = cookieValue(request, cookieName(request));
  if (!id) { return null; }
  const hash = await digest(id);
  const found = await db(env, "SELECT credential_id, expires_at FROM sessions WHERE token_hash = ?", hash).first();
  if (!found) { return null; }
  if (found.expires_at <= Date.now()) {
    await db(env, "DELETE FROM sessions WHERE token_hash = ?", hash).run();
    return null;
  }
  return { id, credentialId: found.credential_id };
}

async function createSession(env, request, credentialId) {
  const id = token();
  await db(env, "INSERT INTO sessions (token_hash, credential_id, expires_at) VALUES (?, ?, ?)",
    await digest(id), credentialId, Date.now() + SESSION_TTL).run();
  return makeCookie(request, id, Math.floor(SESSION_TTL / 1000));
}

function loginRedirect() {
  return new Response(null, { status: 303, headers: { location: "/login", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

async function requireSession(env, request) {
  const current = await session(env, request);
  if (current) { return current; }
  return null;
}

async function makeChallenge(env, request, options, kind, purpose, inviteHash = "") {
  const id = token();
  const url = new URL(request.url);
  await db(env, "DELETE FROM challenges WHERE expires_at <= ?", Date.now()).run();
  await db(env, "INSERT INTO challenges (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    id, kind, options.challenge, Date.now() + CHALLENGE_TTL, url.origin, url.hostname, purpose, inviteHash).run();
  return id;
}

async function consumeChallenge(env, id, kind, request) {
  if (typeof id !== "string") { return null; }
  const attempt = await db(env, "DELETE FROM challenges WHERE id = ? AND kind = ? AND expires_at > ? RETURNING *", id, kind, Date.now()).first();
  if (!attempt || attempt.origin !== new URL(request.url).origin) { return null; }
  return attempt;
}

function toNumber(value) {
  return parseFloat(String(value).replace(/,/g, "").replace(/\u2212/g, "-"));
}

function parseStockPage(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  let description = "";
  for (const tag of tags) {
    const name = tag.match(/\b(?:name|property)=["']([^"']+)["']/i);
    if (name && ["description", "og:description"].includes(name[1].toLowerCase())) {
      const content = tag.match(/\bcontent=["']([^"']*)["']/i);
      if (content) { description = content[1]; break; }
    }
  }
  const match = description.match(/([A-Z0-9-]+) is KSh\s?([\d,]+(?:\.\d+)?) \(([+\-\u2212]?[\d.]+)%\) on NSE Kenya, updated (\d{1,2}) ([A-Za-z]{3}) (\d{4})/);
  if (!match) { throw new Error("price line not found in the page description"); }
  const price = toNumber(match[2]);
  const changePct = toNumber(match[3]);
  const month = MONTHS[match[5].toLowerCase()];
  if (!month || !(price > 0) || Number.isNaN(changePct)) { throw new Error("price line could not be read"); }
  const asOf = match[6] + "-" + String(month).padStart(2, "0") + "-" + String(match[4]).padStart(2, "0");
  const previous = price / (1 + changePct / 100);
  const result = { ticker: match[1], price, changePct, change: Math.round((price - previous) * 100) / 100, asOf };
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const range = text.match(/52-Week Range\s*KSh\s*([\d,.]+)\s*Low\s*KSh\s*([\d,.]+)\s*High/i);
  if (range) { result.lo52 = toNumber(range[1]); result.hi52 = toNumber(range[2]); }
  const six = text.match(/Price history\s*([+\-\u2212][\d.]+)%\s*6M/i);
  if (six) { result.chg6m = toNumber(six[1]); }
  return result;
}

async function refreshPrices(env) {
  const portfolio = await getData(env, "portfolio");
  const prices = await getData(env, "prices");
  const held = [...new Set(portfolio.trades.map((trade) => trade.ticker))];
  const watch = Object.keys(prices.watch || {});
  const report = { updated: [], failed: [], date: null };
  const parsed = {};
  for (const ticker of [...held, ...watch]) {
    try {
      const response = await fetch("https://www.mansamarkets.com/kenya/" + ticker.toLowerCase(), {
        headers: { "user-agent": "nse-portfolio-dashboard/1.0 (personal use)", accept: "text/html" },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) { throw new Error("HTTP " + response.status); }
      const quote = parseStockPage(await response.text());
      if (quote.ticker !== ticker) { throw new Error("page was for " + quote.ticker); }
      parsed[ticker] = quote;
      report.updated.push(ticker);
    } catch (error) {
      report.failed.push({ ticker, reason: error.message });
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
  }

  const snapshots = prices.snapshots.slice().sort((a, b) => a.date.localeCompare(b.date));
  const heldParsed = held.filter((ticker) => parsed[ticker]);
  if (heldParsed.length) {
    const counts = {};
    heldParsed.forEach((ticker) => { counts[parsed[ticker].asOf] = (counts[parsed[ticker].asOf] || 0) + 1; });
    const date = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || b.localeCompare(a))[0];
    report.date = date;
    let snapshot = snapshots.find((item) => item.date === date);
    if (!snapshot) {
      snapshot = { date, label: "Close", source: "Mansa Markets stock pages", quotes: JSON.parse(JSON.stringify(snapshots.at(-1)?.quotes || {})) };
      prices.snapshots.push(snapshot);
    }
    held.forEach((ticker) => {
      if (parsed[ticker]) {
        const quote = parsed[ticker];
        snapshot.quotes[ticker] = { price: quote.price, change: quote.change, changePct: quote.changePct, asOf: quote.asOf };
      }
    });
    prices.updated = new Date().toISOString().slice(0, 10);
  }
  Object.keys(parsed).forEach((ticker) => {
    const quote = parsed[ticker];
    if (prices.stocks[ticker]) {
      if (quote.lo52 !== undefined) { prices.stocks[ticker].lo52 = quote.lo52; }
      if (quote.hi52 !== undefined) { prices.stocks[ticker].hi52 = quote.hi52; }
      if (quote.chg6m !== undefined) { prices.stocks[ticker].chg6m = quote.chg6m; }
    } else if (prices.watch && prices.watch[ticker]) {
      prices.watch[ticker].price = quote.price;
      prices.watch[ticker].asOf = quote.asOf;
    }
  });
  if (report.updated.length) { await putData(env, "prices", prices); }
  return { report, prices };
}

async function askClaude(env, question, context) {
  if (!env.ANTHROPIC_API_KEY) {
    throw Object.assign(new Error("Claude is not configured for this site."), { status: 503 });
  }
  const system = `You are a careful portfolio analyst. Use only the supplied portfolio data. Explain uncertainty and distinguish facts from assumptions. Do not tell the user to buy or sell.`;
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 1000, system,
      messages: [{ role: "user", content: "Portfolio data (JSON):\n" + context + "\n\nQuestion: " + question }]
    }),
    signal: AbortSignal.timeout(90000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { throw Object.assign(new Error(data.error?.message || "The Anthropic API request failed."), { status: 502 }); }
  return (data.content || []).filter((block) => block.type === "text").map((block) => block.text).join("\n").trim() || "The model returned no text.";
}

async function routeAuth(request, env, url) {
  const path = url.pathname;
  const setupToken = env.AUTH_SETUP_TOKEN || "";
  if (path === "/auth/status" && request.method === "GET") {
    const row = await db(env, "SELECT COUNT(*) AS total FROM credentials").first();
    return json(200, { hasCredentials: row.total > 0, setupAvailable: !!setupToken && row.total === 0 });
  }
  if (["POST"].includes(request.method) && path !== "/auth/login/options" && path !== "/auth/login/verify" && path !== "/auth/register/options" && path !== "/auth/register/verify" && path !== "/auth/logout" && path !== "/auth/invites" && path !== "/auth/credentials/revoke") {
    return json(404, { error: "Unknown authentication endpoint." });
  }
  if (request.method === "POST" && !sameOrigin(request)) { return json(403, { error: "Request origin not allowed." }); }
  if (path === "/auth/register/options" && request.method === "POST") {
    const body = await bodyJson(request);
    const rows = await db(env, "SELECT id, transports FROM credentials").all();
    const credentials = rows.results || [];
    if (credentials.length >= MAX_PASSKEYS) { return json(409, { error: "The admin account already has the maximum number of passkeys." }); }
    let purpose;
    let inviteHash = "";
    if (credentials.length === 0) {
      if (!setupToken) { return json(503, { error: "Passkey setup is not configured." }); }
      const supplied = await digest(body.setupToken);
      const expected = await digest(setupToken);
      if (!constantTimeEqual(supplied, expected)) { return json(403, { error: "The setup token is invalid." }); }
      purpose = "setup";
    } else {
      inviteHash = await digest(body.inviteToken);
      const invite = await db(env, "SELECT token_hash FROM invites WHERE token_hash = ? AND expires_at > ?", inviteHash, Date.now()).first();
      if (!invite) { return json(403, { error: "The invitation is invalid or expired." }); }
      purpose = "invite";
    }
    const rpID = url.hostname;
    const options = await generateRegistrationOptions({
      rpName: "NSE Portfolio",
      rpID,
      userID: new TextEncoder().encode("nse-portfolio-admin"),
      userName: "admin",
      userDisplayName: "Admin",
      attestationType: "none",
      excludeCredentials: credentials.map((credential) => ({ id: credential.id, transports: JSON.parse(credential.transports) })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" }
    });
    const attemptId = await makeChallenge(env, request, options, "registration", purpose, inviteHash);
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
    const existing = await db(env, "SELECT id FROM credentials WHERE id = ?", credential.id).first();
    const count = await db(env, "SELECT COUNT(*) AS total FROM credentials").first();
    if (existing || count.total >= MAX_PASSKEYS) { return json(409, { error: "This passkey cannot be added to the admin account." }); }
    if (attempt.purpose === "setup") {
      if (count.total !== 0 || !setupToken) { return json(409, { error: "Initial passkey setup has already been completed." }); }
    } else {
      const invite = await db(env, "DELETE FROM invites WHERE token_hash = ? AND expires_at > ? RETURNING token_hash",
        attempt.invite_hash, Date.now()).first();
      if (!invite) { return json(403, { error: "The invitation is invalid or expired." }); }
    }
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) : "";
    await db(env, "INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      credential.id, Buffer.from(credential.publicKey).toString("base64url"), credential.counter,
      JSON.stringify(body.response?.response?.transports || []),
      label || (attempt.purpose === "setup" ? "Admin device" : "Affiliate device"),
      new Date().toISOString(), info.credentialDeviceType, info.credentialBackedUp ? 1 : 0).run();
    const cookie = await createSession(env, request, credential.id);
    return json(200, { ok: true }, { "set-cookie": cookie });
  }
  if (path === "/auth/login/options" && request.method === "POST") {
    const rows = await db(env, "SELECT id, transports FROM credentials").all();
    const credentials = rows.results || [];
    if (!credentials.length) { return json(409, { error: "No admin passkey is registered yet." }); }
    const options = await generateAuthenticationOptions({
      rpID: url.hostname,
      allowCredentials: credentials.map((credential) => ({ id: credential.id, transports: JSON.parse(credential.transports) })),
      userVerification: "required"
    });
    const attemptId = await makeChallenge(env, request, options, "authentication", "login");
    return json(200, { attemptId, options });
  }
  if (path === "/auth/login/verify" && request.method === "POST") {
    const body = await bodyJson(request);
    const attempt = await consumeChallenge(env, body.attemptId, "authentication", request);
    if (!attempt) { return json(400, { error: "The sign-in attempt expired. Try again." }); }
    const id = body.response?.id;
    const row = await db(env, "SELECT * FROM credentials WHERE id = ?", id).first();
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
    const updated = await db(env, "UPDATE credentials SET counter = ? WHERE id = ? RETURNING id",
      verification.authenticationInfo.newCounter, id).first();
    if (!updated) { return json(401, { error: "This passkey is no longer registered." }); }
    const cookie = await createSession(env, request, id);
    return json(200, { ok: true }, { "set-cookie": cookie });
  }
  if (path === "/auth/logout" && request.method === "POST") {
    const current = await requireSession(env, request);
    if (!current) { return json(401, { error: "Sign in with a passkey to continue." }); }
    await db(env, "DELETE FROM sessions WHERE token_hash = ?", await digest(current.id)).run();
    return json(200, { ok: true }, { "set-cookie": makeCookie(request, "", 0) });
  }

  const current = await requireSession(env, request);
  if (!current) { return json(401, { error: "Sign in with a passkey to continue." }); }
  if (path === "/auth/credentials" && request.method === "GET") {
    const rows = await db(env, "SELECT id, label, created_at, device_type, backed_up FROM credentials ORDER BY created_at").all();
    return json(200, { credentials: (rows.results || []).map((row) => ({
      id: row.id, label: row.label, createdAt: row.created_at, deviceType: row.device_type, backedUp: !!row.backed_up
    })) });
  }
  if (path === "/auth/credentials/revoke" && request.method === "POST") {
    const body = await bodyJson(request);
    const count = await db(env, "SELECT COUNT(*) AS total FROM credentials").first();
    if (count.total <= 1) { return json(409, { error: "The last passkey cannot be revoked. Add another first." }); }
    const deleted = await db(env, "DELETE FROM credentials WHERE id = ? RETURNING id", body.id).first();
    if (!deleted) { return json(404, { error: "Passkey not found." }); }
    await db(env, "DELETE FROM sessions WHERE credential_id = ?", deleted.id).run();
    return json(200, { ok: true });
  }
  if (path === "/auth/invites" && request.method === "POST") {
    const count = await db(env, "SELECT COUNT(*) AS total FROM credentials").first();
    if (count.total >= MAX_PASSKEYS) { return json(409, { error: "The admin account already has two passkeys." }); }
    const invite = token();
    const expires = Date.now() + INVITE_TTL;
    await db(env, "DELETE FROM invites WHERE expires_at <= ?", Date.now()).run();
    await db(env, "DELETE FROM invites").run();
    await db(env, "INSERT INTO invites (token_hash, expires_at) VALUES (?, ?)", await digest(invite), expires).run();
    return json(200, { token: invite, expiresAt: new Date(expires).toISOString() });
  }
  return json(404, { error: "Unknown authentication endpoint." });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/healthz" && (request.method === "GET" || request.method === "HEAD")) {
        return json(200, { ok: true });
      }
      if ((url.pathname === "/login" || url.pathname === "/auth.js") && (request.method === "GET" || request.method === "HEAD")) {
        const asset = await env.ASSETS.fetch(request);
        return withSecurityHeaders(request, asset);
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
          return withSecurityHeaders(request, json(200, {
            ai: !!env.ANTHROPIC_API_KEY,
            model: env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
            refresh: true
          }));
        }
        await ensureData(env, request);
        if (url.pathname === "/api/refresh" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          return withSecurityHeaders(request, json(200, Object.assign({ ok: true }, await refreshPrices(env))));
        }
        if (url.pathname === "/api/insights" && request.method === "POST") {
          if (!sameOrigin(request)) { return withSecurityHeaders(request, json(403, { error: "Request origin not allowed." })); }
          const body = await bodyJson(request);
          const question = typeof body.question === "string" ? body.question.trim() : "";
          const context = typeof body.context === "string" ? body.context : "";
          if (!question || question.length > 1500 || context.length > 30000) {
            return withSecurityHeaders(request, json(400, { error: "The question is missing or too long." }));
          }
          return withSecurityHeaders(request, json(200, { text: await askClaude(env, question, context) }));
        }
        return withSecurityHeaders(request, json(404, { error: "Unknown endpoint." }));
      }
      if (url.pathname === "/data/portfolio.json" || url.pathname === "/data/prices.json") {
        const current = await requireSession(env, request);
        if (!current) { return withSecurityHeaders(request, loginRedirect()); }
        await ensureData(env, request);
        const key = url.pathname.endsWith("portfolio.json") ? "portfolio" : "prices";
        const data = await getData(env, key);
        return withSecurityHeaders(request, json(200, data));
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
