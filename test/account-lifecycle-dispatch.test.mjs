import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../worker.mjs";

function cbor(value) {
  const head = (major, length) => {
    if (length < 24) return Buffer.from([(major << 5) | length]);
    if (length < 256) return Buffer.from([(major << 5) | 24, length]);
    if (length < 65536) return Buffer.from([(major << 5) | 25, length >> 8, length & 255]);
    throw new Error("Synthetic attestation value is too large");
  };
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  if (typeof value === "string") {
    const bytes = Buffer.from(value);
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (value && typeof value === "object") {
    const entries = value instanceof Map ? [...value] : Object.entries(value);
    return Buffer.concat([head(5, entries.length), ...entries.flatMap(([key, item]) => [cbor(key), cbor(item)])]);
  }
  throw new Error("Unsupported synthetic attestation value");
}

function syntheticRegistration(challenge, origin, rpId) {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const credentialId = randomBytes(24);
  const coseKey = cbor(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]
  ]));
  const authData = Buffer.concat([
    createHash("sha256").update(rpId).digest(), Buffer.from([0x45]), Buffer.from([0, 0, 0, 0]),
    Buffer.alloc(16), Buffer.from([credentialId.length >> 8, credentialId.length & 255]), credentialId, coseKey
  ]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
  const attestationObject = cbor({ fmt: "none", attStmt: new Map(), authData });
  return {
    id: credentialId.toString("base64url"), rawId: credentialId.toString("base64url"), type: "public-key",
    response: {
      clientDataJSON: clientDataJSON.toString("base64url"), attestationObject: attestationObject.toString("base64url"),
      transports: ["internal"]
    }, clientExtensionResults: {}
  };
}

test("Worker verifies signup once, revokes owned credentials and logs out only the active session", async t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          const statement = sqlite.prepare(sql);
          return {
            first: () => statement.get(...args) ?? null,
            run: () => statement.run(...args)
          };
        }
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        statements.forEach(statement => statement.run());
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const credential = sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Fixture', '2026-12-10', 'singleDevice', 0, ?)");
  const session = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)");
  const hash = value => createHash("sha256").update(value).digest("hex");
  sqlite.exec("INSERT INTO users (id, display_name, status, created_at) VALUES ('fixture-other', 'Other fixture', 'active', '2026-12-10')");
  for (const [id, user] of [["owned-main", "legacy-owner"], ["owned-extra", "legacy-owner"], ["other-key", "fixture-other"]]) {
    credential.run(id, user);
    session.run(hash(id), id, Date.now() + 60_000, user);
  }
  const origin = "https://portfolio.example";
  const request = (path, body, token = "owned-main") => worker.fetch(new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json", cookie: "__Host-admin_session=" + token },
    body: JSON.stringify(body)
  }), { DB });
  const emails = [];
  const signupRequest = (path, body, emailEnabled = true) => worker.fetch(new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body)
  }), {
    DB,
    ...(emailEnabled ? { EMAIL_DELIVERY: {
      async fetch(message) {
        emails.push(await message.json());
        return new Response(null, { status: 204 });
      }
    } } : {})
  });
  const signup = { email: "fixture-signup@example.test", displayName: "Fixture signup" };
  assert.equal((await signupRequest("/auth/signup", {}, false)).status, 400);
  assert.equal((await signupRequest("/auth/signup", signup, false)).status, 503);
  assert.equal((await signupRequest("/auth/signup", signup)).status, 200);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, signup.email);
  const verificationToken = decodeURIComponent(emails[0].text.split("#verify=")[1]);
  const verifySignup = () => signupRequest("/auth/signup/verify", { token: verificationToken });
  const verified = await verifySignup();
  assert.equal(verified.status, 200);
  assert.equal(typeof (await verified.json()).enrollmentToken, "string");
  assert.equal((await verifySignup()).status, 400);
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(signup.email).status, "active");

  const recoveryRequest = email => signupRequest("/auth/recovery/request", { email });
  assert.equal((await recoveryRequest("unknown@example.test")).status, 200);
  assert.equal(emails.length, 1, "an unknown address must not trigger mail");
  assert.equal((await recoveryRequest(signup.email)).status, 200);
  assert.equal(emails.length, 2);
  const recoveryToken = decodeURIComponent(emails[1].text.split("#recover=")[1]);
  const verifyRecovery = () => signupRequest("/auth/recovery/verify", { token: recoveryToken });
  const recovery = await verifyRecovery();
  assert.equal(recovery.status, 200);
  const recoveryData = await recovery.json();
  assert.equal(recoveryData.recovery, true);
  assert.equal(typeof recoveryData.enrollmentToken, "string");
  assert.equal((await verifyRecovery()).status, 400);

  const revoke = id => request("/auth/credentials/revoke", { id });
  assert.equal((await revoke("owned-extra")).status, 200);
  assert.equal((await request("/auth/logout", {}, "owned-extra")).status, 401);
  for (const id of ["unknown-key", "other-key"]) {
    const response = await revoke(id);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Passkey not found." });
  }
  assert.equal((await revoke("owned-main")).status, 409);

  session.run(hash("sibling-session"), "owned-main", Date.now() + 60_000, "legacy-owner");
  session.run(hash("expired-session"), "owned-main", Date.now() - 1, "legacy-owner");
  assert.equal((await request("/auth/logout", {}, "expired-session")).status, 401);
  assert.equal(sqlite.prepare("SELECT token_hash FROM sessions WHERE token_hash = ?").get(hash("expired-session")), undefined);
  sqlite.prepare("INSERT INTO monitor_devices VALUES ('device-fixture', 'legacy-owner', ?, 'owned-main', 'order-fixture')").run(hash("owned-main"));
  sqlite.exec("INSERT INTO monitor_delivery VALUES ('device-fixture', 'event-fixture', '{}', 0)");
  const logout = await request("/auth/logout", {});
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { ok: true });
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/i);
  assert.equal((await request("/auth/logout", {})).status, 401);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM monitor_devices").get().total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM monitor_delivery").get().total, 0);
  const surviving = sqlite.prepare("SELECT token_hash FROM sessions ORDER BY token_hash").all().map(row => row.token_hash);
  assert.deepEqual(surviving, [hash("sibling-session"), hash("other-key")].sort());
});

test("Worker recovery registration atomically replaces credentials and sessions", async t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const DB = {
    prepare(sql) {
      return { bind(...args) {
        const statement = sqlite.prepare(sql);
        return { first: () => statement.get(...args) ?? null, run: () => statement.run(...args), all: () => ({ results: statement.all(...args) }) };
      } };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try { statements.forEach(statement => statement.run()); sqlite.exec("COMMIT"); }
      catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    }
  };
  const digestToken = value => createHash("sha256").update(value).digest("hex");
  const now = Date.now();
  sqlite.prepare("UPDATE users SET email = ?, status = 'active' WHERE id = 'legacy-owner'").run("owner@example.test");
  const credential = sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', ?, ?, 'singleDevice', 0, 'legacy-owner')");
  credential.run("lost-passkey", "Lost device", "2026-12-01");
  credential.run("spare-passkey", "Spare device", "2026-12-02");
  const session = sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, 'legacy-owner')");
  session.run(digestToken("old-session"), "lost-passkey", now + 60_000);
  session.run(digestToken("spare-session"), "spare-passkey", now + 60_000);
  sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, 'legacy-owner')").run(digestToken("old-invite"), now + 60_000);
  const grant = sqlite.prepare("INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, ?, 'legacy-owner', 'owner@example.test', ?, ?)");
  for (const [token, purpose] of [["recovery-grant", "recover"], ["recovery-enroll", "recover-enroll"], ["other-enroll", "enroll"]]) {
    grant.run(digestToken(token), purpose, now + 60_000, now);
  }
  const origin = "https://portfolio.example";
  const env = { DB };
  const post = (path, body, cookie) => worker.fetch(new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json", ...(cookie ? { cookie: "__Host-admin_session=" + cookie } : {}) },
    body: JSON.stringify(body)
  }), env);
  const optionsResponse = await post("/auth/register/options", { recoveryToken: "recovery-enroll" });
  assert.equal(optionsResponse.status, 200);
  const { attemptId, options } = await optionsResponse.json();
  const response = syntheticRegistration(options.challenge, origin, "portfolio.example");
  const registered = await post("/auth/register/verify", { attemptId, label: "Replacement", response });
  assert.equal(registered.status, 200);
  const newCookie = registered.headers.get("set-cookie").match(/__Host-admin_session=([^;]+)/)[1];
  const keys = sqlite.prepare("SELECT id FROM credentials WHERE user_id = 'legacy-owner'").all().map(row => row.id);
  assert.deepEqual(keys, [response.id]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE credential_id IN ('lost-passkey', 'spare-passkey')").get().total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE token_hash = ? AND credential_id = ? AND user_id = 'legacy-owner'").get(digestToken(newCookie), response.id).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM invites WHERE user_id = 'legacy-owner'").get().total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = 'legacy-owner' AND purpose IN ('recover', 'recover-enroll', 'enroll')").get().total, 0);
  assert.equal((await post("/auth/register/verify", { attemptId, response })).status, 400, "the registration challenge is single-use");
  assert.equal((await post("/auth/register/options", { recoveryToken: "recovery-enroll" })).status, 403, "the recovery enrollment grant is consumed");
});
