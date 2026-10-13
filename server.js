#!/usr/bin/env node
/*
 * server.js: a tiny local web server with no dependencies (Node 18 or newer).
 *   - serves the dashboard from ./public
 *   - POST /api/refresh   re-reads end-of-day prices (see scripts/refresh-prices.js)
 *   - POST /api/insights  forwards a question to the Anthropic API using YOUR key from .env
 * It listens on 127.0.0.1 only, and rejects requests that come from other websites.
 */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { refresh } = require("./scripts/refresh-prices");
const { SYSTEM } = require("./public/js/ai.js");

function loadEnv() {
  try {
    const text = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
    text.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !m[0].trim().startsWith("#") && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    });
  } catch (e) { /* no .env file: fine */ }
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon"
};

function createServer(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const fetchImpl = opts.fetchImpl || fetch;
  const publicDir = path.join(__dirname, "public");
  const dataDir = path.join(publicDir, "data");
  const model = () => env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  let allowedHosts = [];

  function sendJson(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(text);
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("Request is too large")); req.destroy(); } else { chunks.push(c); } });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }

  function trusted(req) {
    const host = (req.headers.host || "").toLowerCase();
    if (!allowedHosts.includes(host)) { return false; }
    const origin = req.headers.origin;
    if (origin) { try { return allowedHosts.includes(new URL(origin).host.toLowerCase()); } catch (e) { return false; } }
    return true;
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

  function serveStatic(req, res, pathname) {
    let rel = decodeURIComponent(pathname);
    if (rel === "/") { rel = "/index.html"; }
    const file = path.normalize(path.join(publicDir, rel));
    if (file !== publicDir && !file.startsWith(publicDir + path.sep)) { res.writeHead(403); res.end("Forbidden"); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("Not found"); return; }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream", "cache-control": ext === ".json" ? "no-store" : "no-cache" });
      res.end(req.method === "HEAD" ? undefined : buf);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/health") {
        return sendJson(res, 200, { ok: true, ai: !!env.ANTHROPIC_API_KEY, model: model(), refresh: true });
      }
      if (url.pathname === "/api/refresh" && req.method === "POST") {
        if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed" }); }
        const out = await (opts.refreshImpl || refresh)({ dataDir });
        return sendJson(res, 200, { ok: true, report: out.report, prices: out.prices });
      }
      if (url.pathname === "/api/insights" && req.method === "POST") {
        if (!trusted(req)) { return sendJson(res, 403, { error: "Request not allowed" }); }
        let body;
        try { body = JSON.parse(await readBody(req, 200 * 1024)); } catch (e) { return sendJson(res, 400, { error: "Send JSON with a question and context." }); }
        const q = typeof body.question === "string" ? body.question.trim() : "";
        const c = typeof body.context === "string" ? body.context : "";
        if (!q || q.length > 1500 || c.length > 30000) { return sendJson(res, 400, { error: "The question is missing or too long." }); }
        const text = await askClaude(q, c);
        return sendJson(res, 200, { text });
      }
      if (url.pathname.startsWith("/api/")) { return sendJson(res, 404, { error: "Unknown endpoint" }); }
      if (req.method !== "GET" && req.method !== "HEAD") { return sendJson(res, 405, { error: "Method not allowed" }); }
      return serveStatic(req, res, url.pathname);
    } catch (e) {
      return sendJson(res, e.status || 500, { error: e.message || "Server error" });
    }
  });

  server.setAllowedHosts = (list) => { allowedHosts = list.map((h) => h.toLowerCase()); };
  return server;
}

module.exports = { createServer, loadEnv };

if (require.main === module) {
  loadEnv();
  const port = parseInt(process.env.PORT, 10) || 5173;
  const host = process.env.HOST || "127.0.0.1";
  const server = createServer();
  server.setAllowedHosts(["localhost:" + port, "127.0.0.1:" + port, "[::1]:" + port, host + ":" + port]);
  server.listen(port, host, () => {
    console.log("NSE Portfolio Dashboard running at http://localhost:" + port);
    console.log(process.env.ANTHROPIC_API_KEY ? "Ask Claude: enabled (" + (process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5") + ")" : "Ask Claude: off (set ANTHROPIC_API_KEY in .env to enable)");
    console.log("Press Ctrl+C to stop.");
  });
}
