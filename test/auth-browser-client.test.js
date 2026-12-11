/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/auth-browser-client.test.js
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

const root = path.join(__dirname, "..");
const authSource = fs.readFileSync(path.join(root, "public/auth.js"), "utf8");
const loginHTML = fs.readFileSync(path.join(root, "public/login.html"), "utf8");
const loginIds = [...loginHTML.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const controlIds = new Set([...loginHTML.matchAll(/<(?:button|input)\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]));

class Element {
  constructor(id) {
    this.id = id;
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.textContent = "";
    this.handlers = new Map();
  }

  addEventListener(type, handler) { this.handlers.set(type, handler); }
  async fire(type) {
    const handler = this.handlers.get(type);
    assert.ok(handler, `${this.id} has a ${type} handler`);
    return handler({ currentTarget: this, preventDefault() {} });
  }
}

function client({ hash = "", routes, credentials = {} }) {
  const elements = new Map(loginIds.map((id) => [id, new Element(id)]));
  const calls = [];
  const navigations = [];
  const location = {
    hash,
    pathname: "/login",
    origin: "https://example.test",
    assign(value) { navigations.push(value); }
  };
  const context = {
    atob,
    btoa,
    URLSearchParams,
    window: {
      isSecureContext: true,
      location,
      history: { replaceState(_state, _title, url) { location.hash = ""; location.pathname = url; } }
    },
    navigator: {
      credentials: {
        async create(options) { return credentials.create ? credentials.create(options) : null; },
        async get(options) { return credentials.get ? credentials.get(options) : null; }
      }
    },
    document: {
      getElementById(id) { return elements.get(id) || null; },
      querySelectorAll(selector) {
        return selector === "button, input" ? [...elements.values()].filter((element) => controlIds.has(element.id)) : [];
      }
    },
    async fetch(url, options = {}) {
      const request = { url, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : undefined };
      calls.push(request);
      const response = await routes(request);
      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status,
        headers: { get(name) { return name.toLowerCase() === "content-type" ? "application/json; charset=utf-8" : null; } },
        async json() { return response.body; }
      };
    }
  };
  vm.runInNewContext(authSource, context, { filename: "public/auth.js" });
  return { elements, calls, navigations, location };
}

async function settleInitialization() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

const ok = body => ({ status: 200, body });

test("browser recovery exchange cleans the fragment and enrolls with the replacement grant", async () => {
  const requestedOptions = [];
  const sent = [];
  const app = client({
    hash: "#recover=mail-link-token",
    routes: async request => {
      sent.push(request);
      if (request.url === "/auth/status") { return ok({ hasCredentials: true, setupAvailable: false, emailAvailable: true }); }
      if (request.url === "/auth/recovery/verify") { return ok({ enrollmentToken: "replacement-enrollment-token" }); }
      if (request.url === "/auth/register/options") {
        return ok({ attemptId: "attempt-1", options: { challenge: "AQID", user: { id: "BAUG" }, excludeCredentials: [] } });
      }
      if (request.url === "/auth/register/verify") { return ok({ ok: true }); }
      throw new Error(`Unexpected request ${request.url}`);
    },
    credentials: {
      async create(options) {
        requestedOptions.push(options.publicKey);
        return { toJSON: () => ({ id: "replacement-key", response: { attestationObject: "synthetic" } }) };
      }
    }
  });

  await settleInitialization();
  assert.equal(app.location.hash, "", "one-time recovery material is removed from the address bar");
  assert.equal(app.elements.get("enrollmentForm").hidden, false);
  assert.match(app.elements.get("intro").textContent, /replacement passkey/);
  assert.deepEqual(sent.slice(0, 2).map(({ url }) => url), ["/auth/status", "/auth/recovery/verify"]);

  await app.elements.get("enrollmentForm").fire("submit");

  assert.deepEqual(Array.from(requestedOptions[0].challenge), [1, 2, 3]);
  assert.deepEqual(Array.from(requestedOptions[0].user.id), [4, 5, 6]);
  assert.deepEqual(sent.find(({ url }) => url === "/auth/register/options").body, { recoveryToken: "replacement-enrollment-token" });
  assert.equal(sent.find(({ url }) => url === "/auth/register/verify").body.response.id, "replacement-key");
  assert.deepEqual(app.navigations, ["/"]);
});

test("browser passkey sign-in sends the discoverable request and displays an API error", async () => {
  const requestedOptions = [];
  const sent = [];
  const app = client({
    routes: async request => {
      sent.push(request);
      if (request.url === "/auth/status") { return ok({ hasCredentials: true, setupAvailable: false, emailAvailable: false }); }
      if (request.url === "/auth/login/options") {
        return ok({ attemptId: "login-1", options: { challenge: "AQID", allowCredentials: [] } });
      }
      if (request.url === "/auth/login/verify") { return { status: 401, body: { error: "This account is unavailable." } }; }
      throw new Error(`Unexpected request ${request.url}`);
    },
    credentials: {
      async get(options) {
        requestedOptions.push(options.publicKey);
        return { toJSON: () => ({ id: "passkey-1", response: { signature: "synthetic" } }) };
      }
    }
  });

  await settleInitialization();
  assert.equal(app.elements.get("loginForm").hidden, false);
  await app.elements.get("loginForm").fire("submit");

  assert.deepEqual(sent.find(({ url }) => url === "/auth/login/options").body, { discoverable: true });
  assert.deepEqual(Array.from(requestedOptions[0].challenge), [1, 2, 3]);
  assert.equal(sent.find(({ url }) => url === "/auth/login/verify").body.response.id, "passkey-1");
  assert.equal(app.elements.get("message").textContent, "This account is unavailable.");
  assert.ok([...controlIds].every((id) => !app.elements.get(id).disabled), "login controls are restored after rejection");
  assert.deepEqual(app.navigations, []);
});
