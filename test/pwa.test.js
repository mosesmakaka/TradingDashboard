/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/pwa.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const root = path.join(__dirname, "..");
const publicDir = path.join(root, "public");
const readPublic = (file) => fs.readFileSync(path.join(publicDir, file), "utf8");

test("PWA manifest and local icon assets are installable", () => {
  const manifest = JSON.parse(readPublic("manifest.webmanifest"));
  assert.equal(manifest.name, "Ziidi Assist");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#f3f6f5");
  assert.deepEqual(manifest.icons.map((icon) => icon.sizes), ["any", "192x192", "512x512", "512x512"]);
  assert.equal(manifest.icons.find((icon) => icon.purpose === "maskable").sizes, "512x512");
  for (const icon of manifest.icons) {
    const file = fs.readFileSync(path.join(publicDir, icon.src.slice(1)));
    if (icon.type === "image/svg+xml") {
      assert.match(file.toString("utf8"), /fill="#245b91"/);
      continue;
    }
    const png = file;
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), Number.parseInt(icon.sizes, 10));
    assert.equal(png.readUInt32BE(20), Number.parseInt(icon.sizes, 10));
  }
});

test("responsive dashboard exposes accessible landmarks and reduced-motion fallbacks", () => {
  const html = readPublic("index.html");
  const css = readPublic("css/styles.css");
  const designTokens = readPublic("css/design-tokens.css");
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/);
  assert.doesNotMatch(html, /user-scalable\s*=\s*no|maximum-scale\s*=/i);
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /class="skip-link" href="#app"/);
  assert.match(html, /<nav class="nav" aria-label="Sections">/);
  assert.match(html, /id="navMore"/);
  assert.match(html, /data-mobile="primary"/);
  assert.doesNotMatch(html, /<input type="date" id="snap"/);
  assert.doesNotMatch(html, /id="latestSnapBtn"/);
  assert.doesNotMatch(html, /class="period-control"|data-period="/);
  assert.doesNotMatch(html, /customPricesBtn|id="custom"/);
  assert.match(designTokens, /width:min\(540px,calc\(100vw - 24px\)\)/);
  assert.match(designTokens, /backdrop-filter:blur\(22px\) saturate\(1\.35\)/);
  assert.match(html, /<main id="app" tabindex="-1"/);
  assert.match(html, /<h1>Portfolio overview<\/h1>/);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /@media\(min-width:761px\) and \(max-width:1099px\)/);
  assert.match(css, /@media\(min-width:1100px\)/);
  assert.match(readPublic("offline.html"), /not showing current market or account information/);
  assert.match(readPublic("offline.html"), /no statements, holdings, passkeys, or account API responses are saved/);
});

function serviceWorkerHarness() {
  const handlers = new Map();
  const stored = new Map();
  const networkCalls = [];
  const cacheWrites = [];
  const cacheDeletions = [];
  let skipWaitingCalls = 0;
  let networkFails = false;
  const origin = "https://ziidi.example";

  function assetPath(value) {
    return new URL(typeof value === "string" ? value : value.url, origin).pathname;
  }

  class TestRequest {
    constructor(input, options = {}) {
      this.url = new URL(typeof input === "string" ? input : input.url, origin).href;
      this.method = options.method || "GET";
      this.mode = options.mode || "cors";
      this.credentials = options.credentials || "same-origin";
    }
  }

  class TestResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status || 200;
      this.ok = this.status >= 200 && this.status < 300;
      this.type = init.type || "basic";
      this.headers = init.headers || {};
    }
    clone() { return new TestResponse(this.body, { status: this.status, type: this.type, headers: this.headers }); }
    async text() { return this.body; }
  }

  const cache = {
    async match(request) { return stored.get(assetPath(request)); },
    async put(request, response) {
      const key = assetPath(request);
      stored.set(key, response);
      cacheWrites.push(key);
    }
  };
  const caches = {
    async open() { return cache; },
    async keys() { return ["ziidi-assist-shell-3"]; },
    async delete(name) { cacheDeletions.push(name); return true; }
  };
  const self = {
    location: new URL(origin + "/sw.js"),
    clients: { claim: async () => {} },
    skipWaiting() { skipWaitingCalls++; },
    addEventListener(name, handler) { handlers.set(name, handler); }
  };
  const mockFetch = async (request) => {
    const pathname = assetPath(request);
    networkCalls.push(pathname);
    if (networkFails) { throw new Error("offline"); }
    return new TestResponse(pathname, { type: "basic" });
  };
  vm.runInNewContext(readPublic("sw.js"), {
    self, caches, fetch: mockFetch, Request: TestRequest, Response: TestResponse, URL, Promise, Set
  }, { filename: "public/sw.js" });

  return {
    handlers, stored, networkCalls, cacheWrites, cacheDeletions, origin,
    async message(data) { handlers.get("message")({ data }); },
    get skipWaitingCalls() { return skipWaitingCalls; },
    setNetworkFails(value) { networkFails = value; },
    async install() {
      let task;
      handlers.get("install")({ waitUntil(value) { task = value; } });
      await task;
    },
    async activate() {
      let task;
      handlers.get("activate")({ waitUntil(value) { task = value; } });
      await task;
    },
    async fetch(pathname, options = {}) {
      let task;
      let intercepted = false;
      handlers.get("fetch")({
        request: new TestRequest(pathname, options),
        respondWith(value) { intercepted = true; task = value; }
      });
      return { intercepted, response: intercepted ? await task : null };
    }
  };
}

test("PWA update activation waits for a new controller before one reload", () => {
  const handlers = new Map();
  const messages = [];
  let reloads = 0;
  const window = { NSE: {} };
  vm.runInNewContext(readPublic("js/pwa-update.js"), { window }, { filename: "public/js/pwa-update.js" });
  const serviceWorker = { addEventListener(name, handler) { handlers.set(name, handler); } };
  const controller = window.NSE.createPwaUpdateController(serviceWorker, () => { reloads++; });
  const waiting = { postMessage(message) { messages.push(message); } };
  assert.equal(controller.apply(null), false, "click without a registration does nothing");
  assert.equal(controller.apply({ waiting: null }), false, "click without a waiting worker does nothing");
  handlers.get("controllerchange")();
  assert.equal(reloads, 0, "an unrelated controller change does not reload the page");
  assert.equal(controller.apply({ waiting }), true);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "SKIP_WAITING");
  assert.equal(reloads, 0, "the page waits for controllerchange after requesting activation");
  handlers.get("controllerchange")();
  assert.equal(reloads, 1);
  handlers.get("controllerchange")();
  assert.equal(reloads, 1, "one activation triggers at most one reload");
  const app = readPublic("js/app.js");
  assert.match(app, /pwaUpdateController\.apply\(swRegistration\)/, "the update button delegates to the tested controller");
  assert.match(app, /NSE\.createPwaUpdateController\(navigator\.serviceWorker, function \(\) \{ window\.location\.reload\(\); \}\)/,
    "the app reload callback is wired to controllerchange");
});

test("service worker accepts only the explicit skip-waiting message", async () => {
  const sw = serviceWorkerHarness();
  await sw.message({ type: "UNRELATED" });
  assert.equal(sw.skipWaitingCalls, 0);
  await sw.message({ type: "SKIP_WAITING" });
  assert.equal(sw.skipWaitingCalls, 1);
  await sw.message({ type: "SKIP_WAITING" });
  assert.equal(sw.skipWaitingCalls, 2);
});

test("service worker caches only the generic local shell and bypasses private routes", async () => {
  const sw = serviceWorkerHarness();
  await sw.install();
  const shell = [...sw.stored.keys()].sort();
  assert.deepEqual(shell, [
    "/css/design-tokens.css", "/css/offline.css", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png",
    "/icons/ziidi-mark.svg", "/manifest.webmanifest", "/offline.html"
  ]);
  const writesAfterInstall = sw.cacheWrites.length;

  for (const pathname of [
    "/data/portfolio.json", "/data/prices.json", "/api/health", "/api/mpesa/import",
    "/auth/login/options", "/manage", "/sw.js", "/js/app.js"
  ]) {
    const result = await sw.fetch(pathname);
    assert.equal(result.intercepted, false, pathname + " must go straight to the server");
  }
  const privateWrites = sw.cacheWrites.slice(writesAfterInstall);
  assert.deepEqual(privateWrites, [], "private and non-allowlisted responses must not be cached");

  sw.setNetworkFails(true);
  const navigation = await sw.fetch("/", { mode: "navigate" });
  assert.equal(navigation.intercepted, true);
  assert.equal(await navigation.response.text(), "/offline.html");
  assert.equal(sw.cacheWrites.length, writesAfterInstall);
});

test("service worker returns a no-store 503 when offline navigation has no cached page", async () => {
  const sw = serviceWorkerHarness();
  await sw.install();
  const writesAfterInstall = sw.cacheWrites.length;
  sw.stored.delete("/offline.html");
  sw.setNetworkFails(true);
  const navigation = await sw.fetch("/portfolio?view=week", { mode: "navigate" });
  assert.equal(navigation.intercepted, true);
  assert.equal(navigation.response.status, 503);
  assert.equal(navigation.response.ok, false);
  assert.equal(navigation.response.headers["content-type"], "text/plain; charset=utf-8");
  assert.equal(navigation.response.headers["cache-control"], "no-store");
  assert.equal(await navigation.response.text(), "Offline. Your private portfolio data is not available.");
  assert.equal(sw.cacheWrites.length, writesAfterInstall, "offline fallback must not write a failed response to cache");
  const privateApi = await sw.fetch("/api/v1/ledger/entries");
  assert.equal(privateApi.intercepted, false, "private API requests stay outside offline navigation handling");
});

test("service worker activation retires the previous shell cache", async () => {
  const sw = serviceWorkerHarness();
  await sw.activate();
  assert.deepEqual(sw.cacheDeletions, ["ziidi-assist-shell-3"]);
});

test("Worker exposes only generic PWA assets without a session", async () => {
  const { default: worker } = await import("../worker.mjs");
  const sessions = new Map();
  const DB = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("FROM sessions WHERE token_hash")) {
            return sessions.get(this.values[0]) || null;
          }
          if (sql.includes("COUNT(*) AS total FROM credentials")) return { total: 0 };
          throw new Error("Unexpected query in PWA auth test: " + sql);
        },
        async all() {
          assert.match(sql, /FROM credentials WHERE user_id/);
          assert.deepEqual(this.values, ["tenant-one"]);
          return { results: [] };
        }
      };
    }
  };
  const assets = [];
  const env = {
    DB,
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        assets.push(url.pathname);
        const file = path.join(publicDir, url.pathname.slice(1));
        return new Response(fs.readFileSync(file), {
          headers: { "content-type": url.pathname.endsWith(".webmanifest") ? "application/manifest+json" : "text/html" }
        });
      }
    }
  };
  for (const asset of ["/manifest.webmanifest", "/offline.html", "/css/offline.css", "/css/design-tokens.css", "/css/auth-redesign.css", "/icons/ziidi-mark.svg", "/icons/icon-192.png"]) {
    const response = await worker.fetch(new Request("https://ziidi.example" + asset), env);
    assert.equal(response.status, 200, asset);
  }
  assert.equal((await worker.fetch(new Request("https://ziidi.example/"), env)).status, 303);
  assert.equal((await worker.fetch(new Request("https://ziidi.example/sw.js"), env)).status, 303);
  assert.equal((await worker.fetch(new Request("https://ziidi.example/manage"), env)).status, 303);
  assert.equal((await worker.fetch(new Request("https://ziidi.example/data/portfolio.json"), env)).status, 303);
  assert.equal((await worker.fetch(new Request("https://ziidi.example/api/health"), env)).status, 401);

  const unauthorizedCredentials = await worker.fetch(new Request("https://ziidi.example/auth/credentials"), env);
  assert.equal(unauthorizedCredentials.status, 401);
  assert.deepEqual(await unauthorizedCredentials.json(), { error: "Sign in with a passkey to continue." });
  const unauthorizedHead = await worker.fetch(new Request("https://ziidi.example/auth/credentials", { method: "HEAD" }), env);
  assert.equal(unauthorizedHead.status, 401);
  assert.equal(await unauthorizedHead.text(), "");

  const token = "signed-in-pwa-test";
  sessions.set(crypto.createHash("sha256").update(token).digest("hex"), {
    user_id: "tenant-one", credential_id: "key-one", expires_at: Date.now() + 60000
  });
  for (const [pathname, headers] of [
    ["/auth/status", {}],
    ["/auth/credentials", { cookie: "__Host-admin_session=" + token }]
  ]) {
    const head = await worker.fetch(new Request("https://ziidi.example" + pathname, { method: "HEAD", headers }), env);
    assert.equal(head.status, 200);
    assert.match(head.headers.get("content-type"), /application\/json/);
    assert.equal(head.headers.get("cache-control"), "no-store");
    assert.equal(await head.text(), "");
  }
  const signedIn = await worker.fetch(new Request("https://ziidi.example/sw.js", {
    headers: { cookie: "__Host-admin_session=" + token }
  }), env);
  assert.equal(signedIn.status, 200);
  assert.match(await signedIn.text(), /CACHE_NAME = CACHE_PREFIX \+ "9"/);
  assert.ok(assets.every((pathname) => !pathname.startsWith("/data/") && !pathname.startsWith("/api/")));
});
