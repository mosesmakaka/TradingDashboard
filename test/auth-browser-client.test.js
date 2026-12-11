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
const manageSource = fs.readFileSync(path.join(root, "public/manage.js"), "utf8");
const loginHTML = fs.readFileSync(path.join(root, "public/login.html"), "utf8");
const manageHTML = fs.readFileSync(path.join(root, "public/manage.html"), "utf8");
const loginIds = [...loginHTML.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const loginHiddenIds = [...loginHTML.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)]
  .filter((match) => /\shidden(?:\s|>)/.test(match[0])).map((match) => match[1]);
const manageIds = [...manageHTML.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const controlIds = new Set([...loginHTML.matchAll(/<(?:button|input)\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]));

class Element {
  constructor(id) {
    this.id = id;
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.textContent = "";
    this.children = [];
    this.attributes = {};
    this.resetCount = 0;
    this.focused = false;
    this.selected = false;
    this.handlers = new Map();
  }

  addEventListener(type, handler) { this.handlers.set(type, handler); }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector() { return this.button || null; }
  reset() { this.resetCount += 1; this.value = ""; }
  focus() { this.focused = true; }
  select() { this.selected = true; }
  async fire(type) {
    const handler = this.handlers.get(type);
    assert.ok(handler, `${this.id} has a ${type} handler`);
    return handler({ currentTarget: this, preventDefault() {} });
  }
}

function client({ hash = "", routes, credentials = {} }) {
  const elements = new Map(loginIds.map((id) => [id, new Element(id)]));
  for (const id of loginHiddenIds) { elements.get(id).hidden = true; }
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
        headers: { get(name) { return name.toLowerCase() === "content-type" ? response.contentType || "application/json; charset=utf-8" : null; } },
        async json() { return response.body; }
      };
    }
  };
  vm.runInNewContext(authSource, context, { filename: "public/auth.js" });
  return { elements, calls, navigations, location };
}

function managementClient({ routes, clipboardWrite }) {
  const elements = new Map(manageIds.map((id) => [id, new Element(id)]));
  const calls = [];
  const navigations = [];
  const location = { origin: "https://example.test", assign(value) { navigations.push(value); } };
  for (const id of ["inviteButton", "logoutButton"]) {
    if (!elements.has(id)) { elements.set(id, new Element(id)); }
  }
  for (const id of ["accountInviteForm", "claimEmailForm"]) {
    elements.get(id).button = new Element(`${id}-submit`);
  }
  const context = {
    URLSearchParams,
    window: { location, confirm: () => true },
    navigator: { clipboard: { async writeText(value) { if (clipboardWrite) { return clipboardWrite(value); } throw new Error("clipboard unavailable"); } } },
    document: {
      getElementById(id) { return elements.get(id) || null; },
      createElement() { return new Element("created"); }
    },
    async fetch(url, options = {}) {
      const request = { url, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : undefined };
      calls.push(request);
      const response = await routes(request);
      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status,
        headers: { get(name) { return name.toLowerCase() === "content-type" ? response.contentType || "application/json; charset=utf-8" : null; } },
        async json() {
          if (response.contentType && !response.contentType.includes("application/json")) { throw new SyntaxError("unexpected upstream HTML"); }
          return response.body;
        }
      };
    }
  };
  vm.runInNewContext(manageSource, context, { filename: "public/manage.js" });
  return { elements, calls, navigations };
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
  let loginOptionsRequests = 0;
  const app = client({
    routes: async request => {
      sent.push(request);
      if (request.url === "/auth/status") { return ok({ hasCredentials: true, setupAvailable: false, emailAvailable: true }); }
      if (request.url === "/auth/login/options") {
        loginOptionsRequests += 1;
        if (loginOptionsRequests > 1) {
          return { status: 401, body: { error: "Unable to start sign-in. If you have an account, request a recovery link." } };
        }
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

  app.elements.get("loginEmail").value = "unknown@example.test";
  await app.elements.get("targetedForm").fire("submit");
  assert.deepEqual(sent.filter(({ url }) => url === "/auth/login/options").at(-1).body, { email: "unknown@example.test" });
  assert.equal(app.elements.get("message").textContent,
    "Unable to start sign-in. If you have an account, request a recovery link.");
  assert.equal(app.elements.get("recoveryForm").hidden, false, "the generic message leaves the recovery action available");
  assert.deepEqual(app.navigations, []);
});

test("browser email-claim link confirms the address and clears its fragment", async () => {
  const app = client({
    hash: "#claim=one-time-claim-token",
    routes: async request => {
      if (request.url === "/auth/status") { return ok({ hasCredentials: true, setupAvailable: false, emailAvailable: true }); }
      if (request.url === "/auth/email/claim/verify") { return ok({ ok: true }); }
      throw new Error(`Unexpected request ${request.url}`);
    }
  });

  await settleInitialization();

  assert.equal(app.location.hash, "");
  assert.equal(app.elements.get("loginForm").hidden, false);
  assert.equal(app.elements.get("message").textContent, "Email address confirmed.");
  assert.equal(app.elements.get("emailActions").hidden, true, "claim links do not expose signup and recovery actions");
  assert.deepEqual(app.calls.find(({ url }) => url === "/auth/email/claim/verify").body, { token: "one-time-claim-token" });
});

test("browser login offers retry after a non-JSON status response", async () => {
  let statusAttempts = 0;
  const app = client({
    routes: async request => {
      if (request.url !== "/auth/status") { throw new Error(`Unexpected request ${request.url}`); }
      statusAttempts += 1;
      if (statusAttempts === 1) {
        return { status: 502, contentType: "text/html", body: "upstream unavailable" };
      }
      return ok({ hasCredentials: true, setupAvailable: false, emailAvailable: false });
    }
  });

  await settleInitialization();
  assert.equal(app.elements.get("retryStatus").hidden, false);
  assert.match(app.elements.get("intro").textContent, /sign-in service is unavailable/);
  await app.elements.get("retryStatus").fire("click");
  assert.equal(app.elements.get("loginForm").hidden, false);
  assert.equal(app.elements.get("retryStatus").hidden, true);
  assert.equal(statusAttempts, 2);
});

test("account management creates and copies a passkey invitation with a manual-copy fallback", async () => {
  const app = managementClient({
    routes: async request => {
      if (request.url === "/auth/credentials") {
        return ok({ emailAvailable: true, credentials: [{ id: "key-1", label: "Primary", createdAt: "2026-12-01T00:00:00Z" }] });
      }
      if (request.url === "/auth/invites") { return ok({ token: "one-time-token" }); }
      throw new Error(`Unexpected request ${request.url}`);
    },
    clipboardWrite: async () => { throw new Error("clipboard permission denied"); }
  });

  await settleInitialization();
  await app.elements.get("inviteButton").fire("click");
  await settleInitialization();

  assert.deepEqual(app.calls.find(({ url }) => url === "/auth/invites").body, {});
  assert.equal(app.elements.get("inviteLink").value, "https://example.test/login#invite=one-time-token");
  assert.equal(app.elements.get("inviteLink").hidden, false);
  assert.equal(app.elements.get("inviteLink").focused, true);
  assert.equal(app.elements.get("inviteLink").selected, true);
  assert.match(app.elements.get("message").textContent, /Copy the selected invitation link/);
  assert.equal(app.elements.get("inviteButton").disabled, false);
});

test("account management sends email invites and claims with trimmed addresses", async () => {
  const app = managementClient({
    routes: async request => {
      if (request.url === "/auth/credentials") {
        return ok({ emailAvailable: true, credentials: [{ id: "key-1", label: "Primary", createdAt: "2026-12-01T00:00:00Z" }] });
      }
      if (["/auth/invites/email", "/auth/email/claim"].includes(request.url)) { return ok({ ok: true }); }
      throw new Error(`Unexpected request ${request.url}`);
    }
  });

  await settleInitialization();
  app.elements.get("accountInviteEmail").value = "  invitee@example.test  ";
  await app.elements.get("accountInviteForm").fire("submit");
  await settleInitialization();
  app.elements.get("claimEmail").value = "  owner@example.test  ";
  await app.elements.get("claimEmailForm").fire("submit");

  assert.deepEqual(app.calls.filter(({ url }) => url === "/auth/invites/email").map(({ body }) => body), [{ email: "invitee@example.test" }]);
  assert.deepEqual(app.calls.filter(({ url }) => url === "/auth/email/claim").map(({ body }) => body), [{ email: "owner@example.test" }]);
  assert.equal(app.elements.get("accountInviteForm").resetCount, 1);
  assert.equal(app.elements.get("claimEmailForm").resetCount, 1);
  assert.equal(app.elements.get("accountInviteForm").button.disabled, false);
  assert.equal(app.elements.get("claimEmailForm").button.disabled, false);
  assert.match(app.elements.get("message").textContent, /verification link will arrive/);
});

test("account management revokes a selected passkey and refreshes the credential list", async () => {
  let revoked = false;
  const credentials = [
    { id: "key-1", label: "Primary", createdAt: "2026-12-01T00:00:00Z" },
    { id: "key-2", label: "Backup", createdAt: "2026-12-02T00:00:00Z" }
  ];
  const app = managementClient({
    routes: async request => {
      if (request.url === "/auth/credentials") {
        return ok({ emailAvailable: true, credentials: revoked ? [credentials[1]] : credentials });
      }
      if (request.url === "/auth/credentials/revoke") { revoked = true; return ok({ ok: true }); }
      throw new Error(`Unexpected request ${request.url}`);
    }
  });

  await settleInitialization();
  const revokeButton = app.elements.get("keys").children[0].children[0].children[1];
  assert.equal(revokeButton.disabled, false);
  await revokeButton.fire("click");

  assert.deepEqual(app.calls.find(({ url }) => url === "/auth/credentials/revoke").body, { id: "key-1" });
  assert.equal(app.elements.get("keys").children[0].children[0].children[0].textContent.startsWith("Backup"), true);
  assert.equal(app.elements.get("message").textContent, "Passkey revoked.");
});

test("account management signs out only after the logout request succeeds", async () => {
  const app = managementClient({
    routes: async request => {
      if (request.url === "/auth/credentials") { return ok({ emailAvailable: false, credentials: [] }); }
      if (request.url === "/auth/logout") { return ok({ ok: true }); }
      throw new Error(`Unexpected request ${request.url}`);
    }
  });

  await settleInitialization();
  await app.elements.get("logoutButton").fire("click");

  assert.deepEqual(app.calls.find(({ url }) => url === "/auth/logout"), { url: "/auth/logout", method: "POST", body: {} });
  assert.deepEqual(app.navigations, ["/login"]);
});

test("account management hides HTML gateway errors behind a clear service message", async () => {
  const app = managementClient({
    routes: async request => {
      if (request.url === "/auth/credentials") {
        return { status: 502, contentType: "text/html", body: "upstream unavailable" };
      }
      throw new Error(`Unexpected request ${request.url}`);
    }
  });

  await settleInitialization();

  assert.equal(app.elements.get("message").textContent,
    "The account service is unavailable. Check your connection and try again.");
});
