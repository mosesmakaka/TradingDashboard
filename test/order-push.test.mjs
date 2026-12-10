/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/order-push.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, verify as verifySignature } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { URL } from "node:url";
import { deliver } from "../scripts/order-monitor.mjs";
import { configured, sendPush } from "../scripts/order-push.mjs";

const decode = value => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

test("APNs sender signs requests, selects alert/activity headers and classifies outcomes", async t => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const outcome = calls.at(-1).init.headers["apns-push-type"] === "liveactivity"
      ? { status: 410, body: { reason: "Unregistered" } }
      : calls.length === 1 ? { status: 200, body: {} }
        : calls.length === 3 ? { status: 400, body: { reason: "Unregistered" } }
          : { status: 503, body: { reason: "ServiceUnavailable" } };
    return { ok: outcome.status >= 200 && outcome.status < 300, status: outcome.status, async json() { return outcome.body; } };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const scenarios = [
    { env: "sandbox", orderId: "", expected: "sent", host: "api.sandbox.push.apple.com", type: "alert" },
    { env: "production", orderId: "order-1", expected: "invalid", host: "api.push.apple.com", type: "liveactivity" },
    { env: "production", orderId: "", expected: "invalid", host: "api.push.apple.com", type: "alert" },
    { env: "production", orderId: "", expected: "retry", host: "api.push.apple.com", type: "alert" }
  ];
  for (const [index, scenario] of scenarios.entries()) {
    const env = {
      APNS_KEY_P8: privatePem,
      APNS_TEAM_ID: "TEAM123456",
      APNS_KEY_ID: `KEY${index}123456`,
      APNS_ENV: scenario.env
    };
    assert.equal(configured(env), true);
    const item = {
      token: `device-${index}`,
      event_key: `event-${index}`,
      expires: 1_800_000_000_000,
      payload: JSON.stringify({ aps: { alert: { title: "Market alert" } } }),
      order_id: scenario.orderId
    };
    const result = await sendPush(env, item);
    assert.equal(result, scenario.expected);
    const call = calls[index];
    assert.equal(call.url, `https://${scenario.host}/3/device/${item.token}`);
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.body, item.payload);
    assert.equal(call.init.headers["apns-topic"], "com.ziidiassist.portfolio" + (scenario.type === "liveactivity" ? ".push-type.liveactivity" : ""));
    assert.equal(call.init.headers["apns-push-type"], scenario.type);
    assert.equal(call.init.headers["apns-priority"], "10");
    assert.equal(call.init.headers["apns-expiration"], "1800000000");
    assert.equal(call.init.headers["apns-collapse-id"], createHash("sha256").update(item.event_key).digest("hex"));

    const authorization = call.init.headers.authorization;
    assert.match(authorization, /^bearer [^.]+\.[^.]+\.[^.]+$/);
    const [, head, payload, signature] = authorization.match(/^bearer ([^.]+)\.([^.]+)\.([^.]+)$/);
    assert.deepEqual(decode(head), { alg: "ES256", kid: env.APNS_KEY_ID });
    const claims = decode(payload);
    assert.equal(claims.iss, env.APNS_TEAM_ID);
    assert.ok(Math.abs(claims.iat - Math.floor(Date.now() / 1000)) <= 2);
    assert.equal(verifySignature("sha256", Buffer.from(head + "." + payload), {
      key: publicKey, dsaEncoding: "ieee-p1363"
    }, Buffer.from(signature, "base64url")), true, "APNs bearer JWT must carry a valid ES256 signature");
  }
  assert.equal(configured({ APNS_KEY_P8: privatePem, APNS_TEAM_ID: "TEAM", APNS_KEY_ID: "KEY", APNS_ENV: "staging" }), false);
  assert.equal(calls.length, scenarios.length, "the mock must receive every request without network access");
});

test("APNs delivery removes sent and invalid events but retains retryable events", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts",
    "0006_private_documents", "0007_email_send_limits_expiry", "0008_purge_monitor_delivery_on_status_change", "0009_monitor_delivery_expiry"]) {
    db.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const tokens = ["network-device", "sent-device", "gone-device", "unregistered-device", "retry-device"];
  const expiryBase = Date.now() + 60_000;
  for (const [index, token] of tokens.entries()) {
    const credentialId = `push-key-${index}`;
    db.prepare("INSERT INTO credentials (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id) VALUES (?, 'fixture', 0, '[]', 'device', 'today', 'singleDevice', 0, 'legacy-owner')").run(credentialId);
    db.prepare("INSERT INTO monitor_devices (token, user_id, session_hash, credential_id, order_id) VALUES (?, 'legacy-owner', 'session', ?, '')").run(token, credentialId);
    db.prepare("INSERT INTO monitor_delivery (token, event_key, payload, expires) VALUES (?, ?, ?, ?)").run(token, `event-${index}`, JSON.stringify({ aps: { alert: { title: "Alert" } } }), expiryBase + index * 1000);
  }
  const env = {
    APNS_KEY_P8: generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ type: "pkcs8", format: "pem" }),
    APNS_TEAM_ID: "TEAM123456", APNS_KEY_ID: "DELIVERY1234", APNS_ENV: "sandbox",
    DB: {
      prepare(sql) {
        let values = [];
        const statement = {
          bind(...args) { values = args; return statement; },
          async all() { return { results: db.prepare(sql).all(...values) }; },
          async run() { return { meta: db.prepare(sql).run(...values) }; }
        };
        return statement;
      }
    }
  };
  const outcomes = new Map([
    ["sent-device", { status: 200, body: {} }],
    ["gone-device", { status: 410, body: { reason: "Unregistered" } }],
    ["unregistered-device", { status: 400, body: { reason: "Unregistered" } }],
    ["retry-device", { status: 503, body: { reason: "ServiceUnavailable" } }]
  ]);
  const originalFetch = globalThis.fetch;
  const requestedTokens = [];
  globalThis.fetch = async url => {
    const token = new URL(url).pathname.split("/").at(-1);
    requestedTokens.push(token);
    if (token === "network-device") throw new TypeError("synthetic transport offline");
    const outcome = outcomes.get(token);
    assert.ok(outcome, `unexpected APNs device token: ${token}`);
    return { ok: outcome.status >= 200 && outcome.status < 300, status: outcome.status, async json() { return outcome.body; } };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await deliver(env);
  assert.deepEqual(requestedTokens, tokens, "one transport failure must not stop later eligible deliveries");
  assert.deepEqual(db.prepare("SELECT token FROM monitor_devices ORDER BY token").all().map(row => row.token), [
    "network-device", "retry-device", "sent-device"
  ], "invalid tokens are removed while successful and retryable devices remain registered");
  assert.deepEqual(db.prepare("SELECT token, event_key FROM monitor_delivery ORDER BY token").all().map(row => [row.token, row.event_key]), [
    ["network-device", "event-0"], ["retry-device", "event-4"]
  ], "transport and HTTP transient failures stay queued, while sent and invalid events clear");
});
