/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/account-lifecycle-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign as signBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../worker.mjs";

test("Worker rejects anonymous cross-origin account-management requests before database access", async () => {
  const DB = { prepare() { throw new Error("Origin rejection must happen before database access"); } };
  const origin = "https://portfolio.example";
  for (const pathname of ["/auth/credentials/revoke", "/auth/invites", "/auth/invites/email", "/auth/email/claim"]) {
    const response = await worker.fetch(new Request(origin + pathname, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: "{}"
    }), { DB });
    assert.equal(response.status, 403, `${pathname} rejects before session or database lookup`);
    assert.deepEqual(await response.json(), { error: "Request origin not allowed." });
  }
});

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

function syntheticRegistration(challenge, origin, rpId, existingCredentialId = "", flags = 0x45) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const credentialId = existingCredentialId ? Buffer.from(existingCredentialId, "base64url") : randomBytes(24);
  const coseKey = cbor(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]
  ]));
  const authData = Buffer.concat([
    createHash("sha256").update(rpId).digest(), Buffer.from([flags]), Buffer.from([0, 0, 0, 0]),
    Buffer.alloc(16), Buffer.from([credentialId.length >> 8, credentialId.length & 255]), credentialId, coseKey
  ]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
  const attestationObject = cbor({ fmt: "none", attStmt: new Map(), authData });
  const response = {
    id: credentialId.toString("base64url"), rawId: credentialId.toString("base64url"), type: "public-key",
    response: {
      clientDataJSON: clientDataJSON.toString("base64url"), attestationObject: attestationObject.toString("base64url"),
      transports: ["internal"]
    }, clientExtensionResults: {}
  };
  Object.defineProperty(response, "testPrivateKey", { value: privateKey });
  return response;
}

function syntheticAuthentication(challenge, origin, rpId, credentialId, privateKey, counter = 1, userHandle = null, flags = 0x05) {
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false }));
  const counterBytes = Buffer.alloc(4);
  counterBytes.writeUInt32BE(counter);
  const authenticatorData = Buffer.concat([
    createHash("sha256").update(rpId).digest(), Buffer.from([flags]), counterBytes
  ]);
  const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
  return {
    id: credentialId, rawId: credentialId, type: "public-key",
    response: {
      authenticatorData: authenticatorData.toString("base64url"),
      clientDataJSON: clientDataJSON.toString("base64url"),
      signature: signBytes("sha256", signed, privateKey).toString("base64url"),
      userHandle
    }, clientExtensionResults: {}
  };
}

test("Worker verifies signup once, revokes owned credentials and logs out only the active session", async t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  let failBatchStatement = 0;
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
            run: () => statement.run(...args),
            all: () => ({ results: statement.all(...args) })
          };
        }
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement, index) => {
          if (failBatchStatement === index + 1) { throw new Error("Injected D1 batch failure"); }
          const result = statement.run();
          return { meta: { changes: result.changes } };
        });
        sqlite.exec("COMMIT");
        return results;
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
  let failSignupEmailDelivery = false;
  const signupRequest = (path, body, emailEnabled = true) => worker.fetch(new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body)
  }), {
    DB,
    ...(emailEnabled ? { EMAIL_DELIVERY: {
      async fetch(message) {
        emails.push(await message.json());
        return new Response(null, { status: failSignupEmailDelivery ? 500 : 204 });
      }
    } } : {})
  });
  const signup = { email: "fixture-signup@example.test", displayName: "Fixture signup" };
  assert.equal((await signupRequest("/auth/signup", {}, false)).status, 400);
  assert.equal((await signupRequest("/auth/signup", signup, false)).status, 503);
  failBatchStatement = 2;
  assert.equal((await signupRequest("/auth/signup", signup)).status, 500, "a D1 failure rolls back pending account creation");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = ?").get(signup.email).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE email = ? AND purpose = 'verify'").get(signup.email).total, 0);
  assert.equal(emails.length, 0, "mail is not sent for an uncommitted account");
  failBatchStatement = 0;
  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  failSignupEmailDelivery = true;
  assert.equal((await signupRequest("/auth/signup", signup)).status, 200, "email failure remains generic and removes an unverified new account");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = ?").get(signup.email).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE email = ? AND purpose = 'verify'").get(signup.email).total, 0);
  failSignupEmailDelivery = false;
  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  assert.equal((await signupRequest("/auth/signup", signup)).status, 200);
  assert.equal(emails.at(-1).to, signup.email);
  const firstVerificationToken = decodeURIComponent(emails.at(-1).text.split("#verify=")[1]);
  const firstVerificationHash = hash(firstVerificationToken);
  failBatchStatement = 3;
  assert.equal((await signupRequest("/auth/signup", { ...signup, displayName: "Updated pending" })).status, 500,
    "a D1 failure rolls back replacement of pending signup verification");
  assert.equal(sqlite.prepare("SELECT display_name FROM users WHERE email = ?").get(signup.email).display_name, signup.displayName);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'").get(firstVerificationHash).total, 1);
  failBatchStatement = 0;
  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  failSignupEmailDelivery = true;
  assert.equal((await signupRequest("/auth/signup", { ...signup, displayName: "Delivery failed" })).status, 200,
    "mail failure remains generic and removes only the attempted replacement token for an existing pending account");
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(signup.email).status, "pending");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE email = ? AND purpose = 'verify'").get(signup.email).total, 0);
  assert.equal(sqlite.prepare("SELECT display_name FROM users WHERE email = ?").get(signup.email).display_name, "Delivery failed");
  failSignupEmailDelivery = false;
  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  const pendingSignup = await signupRequest("/auth/signup", { ...signup, displayName: "Updated pending" });
  assert.equal(pendingSignup.status, 200);
  const pendingSignupBody = await pendingSignup.json();
  assert.deepEqual(pendingSignupBody, { ok: true });
  const verificationToken = decodeURIComponent(emails.at(-1).text.split("#verify=")[1]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'").get(firstVerificationHash).total, 0);
  const verifySignup = () => signupRequest("/auth/signup/verify", { token: verificationToken });
  const verificationHash = hash(verificationToken);
  failBatchStatement = 2;
  assert.equal((await verifySignup()).status, 500, "a D1 failure does not partly verify signup");
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(signup.email).status, "pending");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'").get(verificationHash).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'enroll'").get(signup.email).total, 0);
  failBatchStatement = 0;
  const verified = await verifySignup();
  assert.equal(verified.status, 200);
  const signupEnrollmentToken = (await verified.json()).enrollmentToken;
  assert.equal(typeof signupEnrollmentToken, "string");
  assert.equal((await verifySignup()).status, 400);
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(signup.email).status, "active");
  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  const activeSignupEmailCount = emails.length;
  const activeSignup = await signupRequest("/auth/signup", { ...signup, displayName: "Must not overwrite active account" });
  assert.equal(activeSignup.status, 200, "active-account signup uses the generic response");
  assert.deepEqual(await activeSignup.json(), pendingSignupBody, "active and pending signup response bodies match");
  assert.equal(emails.length, activeSignupEmailCount, "active-account signup sends no email");
  assert.equal(sqlite.prepare("SELECT display_name FROM users WHERE email = ?").get(signup.email).display_name,
    "Updated pending", "active-account signup does not change account data");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'verify'").get(signup.email).total, 0,
    "active-account signup creates no verification token");
  const staleOptionsResponse = await signupRequest("/auth/register/options", { enrollmentToken: signupEnrollmentToken });
  assert.equal(staleOptionsResponse.status, 200);
  const { attemptId: staleAttemptId, options: staleOptions } = await staleOptionsResponse.json();
  sqlite.prepare("DELETE FROM email_tokens WHERE token_hash = ?").run(hash(signupEnrollmentToken));
  const staleRegistration = await signupRequest("/auth/register/verify", {
    attemptId: staleAttemptId, response: syntheticRegistration(staleOptions.challenge, origin, "portfolio.example")
  });
  assert.equal(staleRegistration.status, 403, "a consumed enrollment grant keeps the account-specific error");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE user_id = (SELECT id FROM users WHERE email = ?)").get(signup.email).total, 0);

  const unverifiedEnrollmentToken = "worker-unverified-registration-enrollment";
  const unverifiedUserId = sqlite.prepare("SELECT id FROM users WHERE email = ?").get(signup.email).id;
  sqlite.prepare("INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'enroll', ?, ?, ?, ?)")
    .run(hash(unverifiedEnrollmentToken), unverifiedUserId, signup.email, Date.now() + 60_000, Date.now());
  const unverifiedOptionsResponse = await signupRequest("/auth/register/options", { enrollmentToken: unverifiedEnrollmentToken });
  assert.equal(unverifiedOptionsResponse.status, 200);
  const unverifiedOptions = await unverifiedOptionsResponse.json();
  const unverifiedCredential = syntheticRegistration(unverifiedOptions.options.challenge, origin, "portfolio.example", "", 0x41);
  const unverifiedRegistrationResponse = await signupRequest("/auth/register/verify", {
    attemptId: unverifiedOptions.attemptId, response: unverifiedCredential
  });
  assert.equal(unverifiedRegistrationResponse.status, 400);
  assert.deepEqual(await unverifiedRegistrationResponse.json(), { error: "Passkey registration could not be verified." });
  assert.equal(unverifiedRegistrationResponse.headers.get("set-cookie"), null);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE id = ? AND user_id = ?")
    .get(unverifiedCredential.id, unverifiedUserId).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?").get(unverifiedUserId).total, 0);
  const unverifiedRetry = await signupRequest("/auth/register/verify", {
    attemptId: unverifiedOptions.attemptId, response: unverifiedCredential
  });
  assert.equal(unverifiedRetry.status, 400, "failed registration consumes its one-time challenge");
  assert.deepEqual(await unverifiedRetry.json(), { error: "The passkey registration expired. Start again." });

  const missingResponseOptions = await request("/auth/login/options", { discoverable: true });
  assert.equal(missingResponseOptions.status, 200);
  const missingResponseAttempt = await missingResponseOptions.json();
  const missingResponse = await request("/auth/login/verify", { attemptId: missingResponseAttempt.attemptId });
  assert.equal(missingResponse.status, 400);
  assert.deepEqual(await missingResponse.json(), { error: "Missing passkey response." });

  const recoveryRequest = email => signupRequest("/auth/recovery/request", { email });
  const recoveryEmailCount = emails.length;
  assert.equal((await recoveryRequest("unknown@example.test")).status, 200);
  assert.equal(emails.length, recoveryEmailCount, "an unknown address must not trigger mail");
  assert.equal((await recoveryRequest(signup.email)).status, 200);
  assert.equal(emails.length, recoveryEmailCount + 1);
  const recoveryToken = decodeURIComponent(emails.at(-1).text.split("#recover=")[1]);
  const verifyRecovery = () => signupRequest("/auth/recovery/verify", { token: recoveryToken });
  const recoveryHash = hash(recoveryToken);
  failBatchStatement = 2;
  assert.equal((await verifyRecovery()).status, 500, "a D1 failure preserves the recovery link");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'recover'").get(recoveryHash).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'recover-enroll'").get(signup.email).total, 0);
  failBatchStatement = 0;
  const recoveryAttempts = await Promise.all([verifyRecovery(), verifyRecovery()]);
  const recoveryStatuses = recoveryAttempts.map(response => response.status).sort((a, b) => a - b);
  assert.deepEqual(recoveryStatuses, [200, 400], "only one concurrent recovery exchange creates an enrollment grant");
  const recovery = recoveryAttempts.find(response => response.status === 200);
  assert.equal(recovery.status, 200);
  const recoveryData = await recovery.json();
  assert.equal(recoveryData.recovery, true);
  assert.equal(typeof recoveryData.enrollmentToken, "string");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'recover-enroll'").get(signup.email).total, 1);
  const replayRecovery = await verifyRecovery();
  assert.equal(replayRecovery.status, 400);
  assert.deepEqual(await replayRecovery.json(), { error: "The recovery link is invalid or expired." });
  const expiredRecoveryToken = "expired-worker-recovery-token";
  sqlite.prepare("INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'recover', (SELECT id FROM users WHERE email = ?), ?, ?, ?)")
    .run(hash(expiredRecoveryToken), signup.email, signup.email, Date.now() - 1, Date.now());
  const expiredRecovery = await signupRequest("/auth/recovery/verify", { token: expiredRecoveryToken });
  assert.equal(expiredRecovery.status, 400);
  assert.deepEqual(await expiredRecovery.json(), { error: "The recovery link is invalid or expired." });

  const inactiveRecoveryToken = "worker-inactive-account-recovery-token";
  const priorRecoveryEnrollments = sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'recover-enroll'").get(signup.email).total;
  sqlite.prepare("INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'recover', (SELECT id FROM users WHERE email = ?), ?, ?, ?)")
    .run(hash(inactiveRecoveryToken), signup.email, signup.email, Date.now() + 60_000, Date.now());
  sqlite.prepare("UPDATE users SET status = 'disabled' WHERE email = ?").run(signup.email);
  const inactiveRecovery = await signupRequest("/auth/recovery/verify", { token: inactiveRecoveryToken });
  assert.equal(inactiveRecovery.status, 400);
  assert.deepEqual(await inactiveRecovery.json(), { error: "The recovery link is invalid or expired." });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'recover'").get(hash(inactiveRecoveryToken)).total, 1,
    "inactive recovery preserves the original one-time link");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'recover-enroll'").get(signup.email).total,
    priorRecoveryEnrollments, "inactive recovery cannot create a replacement enrollment grant");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE user_id = (SELECT id FROM users WHERE email = ?)").get(signup.email).total, 0);

  const revoke = id => request("/auth/credentials/revoke", { id });
  failBatchStatement = 2;
  assert.equal((await revoke("owned-extra")).status, 500, "a D1 failure does not partly revoke a passkey");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE id = 'owned-extra' AND user_id = 'legacy-owner'").get().total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE token_hash = ? AND credential_id = 'owned-extra'").get(hash("owned-extra")).total, 1);
  failBatchStatement = 0;
  const revokeRace = await Promise.all([revoke("owned-extra"), revoke("owned-extra")]);
  assert.deepEqual(revokeRace.map(response => response.status).sort((a, b) => a - b), [200, 404]);
  assert.equal((await request("/auth/logout", {}, "owned-extra")).status, 401);
  for (const id of ["unknown-key", "other-key"]) {
    const response = await revoke(id);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Passkey not found." });
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE id = 'other-key' AND user_id = 'fixture-other'").get().total, 1,
    "a cross-tenant revoke attempt must preserve the target credential");
  const otherUserCredentials = await worker.fetch(new Request(origin + "/auth/credentials", {
    headers: { cookie: "__Host-admin_session=other-key" }
  }), { DB });
  assert.equal(otherUserCredentials.status, 200);
  assert.deepEqual((await otherUserCredentials.json()).credentials.map(item => item.id), ["other-key"]);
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

  grant.run(digestToken("stale-recovery-enroll"), "recover-enroll", now + 60_000, now);
  const staleRecoveryOptions = await post("/auth/register/options", { recoveryToken: "stale-recovery-enroll" });
  assert.equal(staleRecoveryOptions.status, 200);
  const staleRecoveryData = await staleRecoveryOptions.json();
  sqlite.prepare("DELETE FROM email_tokens WHERE token_hash = ?").run(digestToken("stale-recovery-enroll"));
  const staleRecoveryRegistration = await post("/auth/register/verify", {
    attemptId: staleRecoveryData.attemptId,
    response: syntheticRegistration(staleRecoveryData.options.challenge, origin, "portfolio.example")
  });
  assert.equal(staleRecoveryRegistration.status, 403);
  assert.deepEqual(await staleRecoveryRegistration.json(), { error: "The account verification or recovery has expired. Start again." });
});

test("Worker refuses registration verification after the account becomes inactive", async t => {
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
  const hash = value => createHash("sha256").update(value).digest("hex");
  const now = Date.now();
  sqlite.prepare("UPDATE users SET email = ?, status = 'active' WHERE id = 'legacy-owner'").run("owner@example.test");
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Existing', ?, 'singleDevice', 0, 'legacy-owner')")
    .run("existing-passkey", "2026-12-10");
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, 'legacy-owner')").run(hash("existing-session"), "existing-passkey", now + 60_000);
  const inviteToken = "deactivation-race-invite";
  sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, 'legacy-owner')").run(hash(inviteToken), now + 60_000);
  const recoveryToken = "deactivation-race-recovery-enrollment";
  sqlite.prepare("INSERT INTO email_tokens (token_hash, purpose, user_id, email, expires_at, created_at) VALUES (?, 'recover-enroll', 'legacy-owner', 'owner@example.test', ?, ?)")
    .run(hash(recoveryToken), now + 60_000, now);
  const origin = "https://portfolio.example";
  const post = (path, body) => worker.fetch(new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
  }), { DB });

  const inviteOptionsResponse = await post("/auth/register/options", { inviteToken });
  assert.equal(inviteOptionsResponse.status, 200);
  const inviteOptions = await inviteOptionsResponse.json();
  const recoveryOptionsResponse = await post("/auth/register/options", { recoveryToken });
  assert.equal(recoveryOptionsResponse.status, 200);
  const recoveryOptions = await recoveryOptionsResponse.json();
  sqlite.prepare("UPDATE users SET status = 'pending' WHERE id = 'legacy-owner'").run();
  const snapshot = () => ({
    credentials: sqlite.prepare("SELECT id, user_id FROM credentials ORDER BY id").all(),
    invites: sqlite.prepare("SELECT token_hash, user_id FROM invites ORDER BY token_hash").all(),
    emailTokens: sqlite.prepare("SELECT token_hash, purpose, user_id FROM email_tokens ORDER BY token_hash").all(),
    sessions: sqlite.prepare("SELECT token_hash, credential_id, user_id FROM sessions ORDER BY token_hash").all()
  });
  const before = snapshot();
  for (const [attempt, response, branch] of [
    [inviteOptions, syntheticRegistration(inviteOptions.options.challenge, origin, "portfolio.example"), "invite"],
    [recoveryOptions, syntheticRegistration(recoveryOptions.options.challenge, origin, "portfolio.example"), "recovery"]
  ]) {
    const result = await post("/auth/register/verify", { attemptId: attempt.attemptId, response });
    assert.equal(result.status, 403, `${branch} registration is refused after deactivation`);
    assert.deepEqual(await result.json(), { error: "This account is not active." });
    assert.deepEqual(snapshot(), before, `inactive ${branch} registration preserves credentials, grants, and sessions`);
    assert.equal((await post("/auth/register/verify", { attemptId: attempt.attemptId, response })).status, 400,
      `the rejected ${branch} challenge remains single-use`);
  }
});

test("Worker email invitation creates one account and one enrollment", async t => {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  let failBatchStatement = 0;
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
      try {
        const results = statements.map((statement, index) => {
          if (failBatchStatement === index + 1) { throw new Error("Injected D1 batch failure"); }
          const result = statement.run();
          return { meta: { changes: result.changes } };
        });
        sqlite.exec("COMMIT");
        return results;
      }
      catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    }
  };
  const digestToken = value => createHash("sha256").update(value).digest("hex");
  const now = Date.now();
  const credentialId = "owner-passkey";
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Owner device', ?, 'singleDevice', 0, 'legacy-owner')").run(credentialId, "2026-12-10");
  sqlite.prepare("INSERT INTO sessions VALUES (?, ?, ?, 'legacy-owner')").run(digestToken("owner-session"), credentialId, now + 60_000);
  const emails = [];
  const origin = "https://portfolio.example";
  const env = { DB, EMAIL_DELIVERY: { async fetch(message) { emails.push(await message.json()); return new Response(null, { status: 204 }); } } };
  const post = (path, body, sessionToken) => worker.fetch(new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json", ...(sessionToken ? { cookie: "__Host-admin_session=" + sessionToken } : {}) },
    body: JSON.stringify(body)
  }), env);
  const inviteEmail = "i".repeat(90) + "@example.test";
  assert.equal((await post("/auth/invites/email", { email: inviteEmail }, "owner-session")).status, 200);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, inviteEmail);
  const expiredInviteToken = decodeURIComponent(emails[0].text.split("#account-invite=")[1]);
  sqlite.prepare("UPDATE email_tokens SET expires_at = ? WHERE token_hash = ?").run(now - 1, digestToken(expiredInviteToken));
  assert.equal((await post("/auth/invites/accept", { token: expiredInviteToken })).status, 400, "expired invitations are rejected");
  assert.equal((await post("/auth/invites/email", { email: inviteEmail }, "owner-session")).status, 200);
  const inviteToken = decodeURIComponent(emails[1].text.split("#account-invite=")[1]);
  const accept = () => post("/auth/invites/accept", { token: inviteToken });
  failBatchStatement = 2;
  assert.equal((await accept()).status, 500, "a D1 failure surfaces without a partial account");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = ?").get(inviteEmail).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'invite'").get(digestToken(inviteToken)).total, 1);
  failBatchStatement = 0;
  const acceptanceRace = await Promise.all([accept(), accept()]);
  const raceStatuses = acceptanceRace.map(response => response.status).sort((a, b) => a - b);
  assert.equal(raceStatuses[0], 200, "one concurrent redemption creates an account");
  assert.ok([400, 409].includes(raceStatuses[1]), "second redemption is rejected: " + JSON.stringify(raceStatuses));
  const accepted = acceptanceRace.find(response => response.status === 200);
  assert.equal(accepted.status, 200);
  const { enrollmentToken } = await accepted.json();
  assert.equal(typeof enrollmentToken, "string");
  assert.equal((await accept()).status, 400, "the emailed invitation is single-use");
  const user = sqlite.prepare("SELECT id, status, email FROM users WHERE email = ?").get(inviteEmail);
  assert.equal(user.status, "active");
  assert.equal(sqlite.prepare("SELECT length(display_name) AS length FROM users WHERE id = ?").get(user.id).length, 80);
  const enrollmentHash = digestToken(enrollmentToken);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'enroll' AND user_id = ?").get(enrollmentHash, user.id).total, 1);
  const optionsResponse = await post("/auth/register/options", { enrollmentToken });
  assert.equal(optionsResponse.status, 200);
  const { attemptId, options } = await optionsResponse.json();
  const response = syntheticRegistration(options.challenge, origin, "portfolio.example");
  const registered = await post("/auth/register/verify", { attemptId, response });
  assert.equal(registered.status, 200);
  const memberCookie = registered.headers.get("set-cookie").match(/__Host-admin_session=([^;]+)/)[1];
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE user_id = ? AND id = ?").get(user.id, response.id).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ?").get(enrollmentHash).total, 0);

  const memberInviteResponse = await post("/auth/invites", {}, memberCookie);
  assert.equal(memberInviteResponse.status, 200);
  const memberInvite = await memberInviteResponse.json();
  const duplicateOptions = await post("/auth/register/options", { inviteToken: memberInvite.token });
  assert.equal(duplicateOptions.status, 200);
  const duplicateData = await duplicateOptions.json();
  const duplicateRegistration = await post("/auth/register/verify", {
    attemptId: duplicateData.attemptId,
    response: syntheticRegistration(duplicateData.options.challenge, origin, "portfolio.example", response.id)
  });
  assert.equal(duplicateRegistration.status, 409);
  assert.deepEqual(await duplicateRegistration.json(), { error: "This passkey cannot be added to the account." });

  const maxPendingAccountRegistrationChallenges = 100;
  sqlite.prepare("DELETE FROM challenges WHERE user_id = ? AND kind = 'registration'").run(user.id);
  const registrationCapQueryPlan = sqlite.prepare(`EXPLAIN QUERY PLAN
    SELECT COUNT(*) FROM challenges WHERE user_id = ? AND kind = 'registration' AND expires_at > ?`).all(user.id, Date.now());
  assert.ok(registrationCapQueryPlan.some(step => step.detail?.includes("challenges_user_expiry")),
    "the registration challenge count uses the existing user/expiry index");
  const registrationAttempts = [];
  for (let index = 0; index < maxPendingAccountRegistrationChallenges; index += 1) {
    const response = await post("/auth/register/options", { inviteToken: memberInvite.token });
    assert.equal(response.status, 200, "the valid invitation can fill the account-specific registration cap");
    registrationAttempts.push(await response.json());
  }
  const cappedRegistrationOptions = await post("/auth/register/options", { inviteToken: memberInvite.token });
  assert.equal(cappedRegistrationOptions.status, 429, "the Worker refuses registration options at the outstanding-challenge cap");
  assert.deepEqual(await cappedRegistrationOptions.json(), { error: "Too many pending passkey attempts." });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = ? AND kind = 'registration' AND expires_at > ?")
    .get(user.id, Date.now()).total, maxPendingAccountRegistrationChallenges, "rejected registration options do not add a D1 challenge row");

  sqlite.prepare("UPDATE challenges SET expires_at = ? WHERE id = ?").run(Date.now() - 1, registrationAttempts[0].attemptId);
  assert.equal((await post("/auth/register/options", { inviteToken: memberInvite.token })).status, 200,
    "expired registration challenges free their account-specific slots");

  sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, 'legacy-owner')")
    .run(digestToken("old-invite"), Date.now() + 60 * 60 * 1000);
  const otherAccountRegistration = await post("/auth/register/options", { inviteToken: "old-invite" });
  assert.equal(otherAccountRegistration.status, 200, "a full account-specific registration set does not block another user's grant");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = 'legacy-owner' AND kind = 'registration'").get().total, 1);

  sqlite.prepare("DELETE FROM challenges WHERE user_id = ? AND kind = 'registration'").run(user.id);
  const seedRegistrationChallenge = sqlite.prepare(`INSERT INTO challenges
    (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id)
    VALUES (?, 'registration', ?, ?, ?, ?, 'invite', ?, ?)`);
  for (let index = 0; index < maxPendingAccountRegistrationChallenges - 1; index += 1) {
    seedRegistrationChallenge.run(`account-registration-slot-${index}`, randomBytes(32).toString("base64url"),
      Date.now() + 5 * 60 * 1000, origin, "portfolio.example", digestToken(memberInvite.token), user.id);
  }
  const concurrentRegistrationOptions = await Promise.all(Array.from({ length: 5 }, () =>
    post("/auth/register/options", { inviteToken: memberInvite.token })));
  assert.deepEqual(concurrentRegistrationOptions.map(result => result.status).sort((a, b) => a - b), [200, 429, 429, 429, 429],
    "the conditional insert keeps concurrent registration requests within the outstanding account cap");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = ? AND kind = 'registration' AND expires_at > ?")
    .get(user.id, Date.now()).total, maxPendingAccountRegistrationChallenges);
  sqlite.prepare("DELETE FROM challenges WHERE user_id = ? AND kind = 'registration'").run(user.id);

  const staleInviteResponse = await post("/auth/invites", {}, memberCookie);
  assert.equal(staleInviteResponse.status, 200);
  const staleInvite = await staleInviteResponse.json();
  const staleInviteOptions = await post("/auth/register/options", { inviteToken: staleInvite.token });
  assert.equal(staleInviteOptions.status, 200);
  const staleInviteData = await staleInviteOptions.json();
  sqlite.prepare("DELETE FROM invites WHERE token_hash = ?").run(digestToken(staleInvite.token));
  const staleInviteRegistration = await post("/auth/register/verify", {
    attemptId: staleInviteData.attemptId,
    response: syntheticRegistration(staleInviteData.options.challenge, origin, "portfolio.example")
  });
  assert.equal(staleInviteRegistration.status, 403);
  assert.deepEqual(await staleInviteRegistration.json(), { error: "The invitation is invalid or expired." });
  assert.equal((await post("/auth/email/claim", { email: "owner@example.test" }, memberCookie)).status, 200);
  const conflictingClaimToken = decodeURIComponent(emails[2].text.split("#claim=")[1]);
  const verifyConflictingClaim = () => post("/auth/email/claim/verify", { token: conflictingClaimToken });
  sqlite.prepare("UPDATE users SET email = 'owner@example.test' WHERE id = 'legacy-owner'").run();
  assert.equal((await verifyConflictingClaim()).status, 409);
  assert.equal(sqlite.prepare("SELECT email FROM users WHERE id = ?").get(user.id).email, inviteEmail);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'claim-email'").get(digestToken(conflictingClaimToken)).total, 1);
  const claimEmail = "verified-member@example.test";
  assert.equal((await post("/auth/email/claim", { email: claimEmail }, memberCookie)).status, 200);
  assert.equal(emails.length, 4);
  const claimToken = decodeURIComponent(emails[3].text.split("#claim=")[1]);
  const verifyClaim = () => post("/auth/email/claim/verify", { token: claimToken });
  const claimHash = digestToken(claimToken);
  failBatchStatement = 2;
  assert.equal((await verifyClaim()).status, 500, "a D1 failure preserves the unverified email claim");
  assert.equal(sqlite.prepare("SELECT email FROM users WHERE id = ?").get(user.id).email, inviteEmail);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'claim-email'").get(claimHash).total, 1);
  failBatchStatement = 0;
  const claimAttempts = await Promise.all([verifyClaim(), verifyClaim()]);
  assert.deepEqual(claimAttempts.map(result => result.status).sort((a, b) => a - b), [200, 400]);
  assert.equal((await verifyClaim()).status, 400, "the email claim is single-use");
  assert.equal(sqlite.prepare("SELECT email FROM users WHERE id = ?").get(user.id).email, claimEmail);

  const disabledClaimEmail = "disabled-claim@example.test";
  assert.equal((await post("/auth/email/claim", { email: disabledClaimEmail }, memberCookie)).status, 200);
  assert.equal(emails.length, 5);
  const disabledClaimToken = decodeURIComponent(emails[4].text.split("#claim=")[1]);
  const claimSnapshot = () => ({
    user: sqlite.prepare("SELECT email, status, email_verified_at FROM users WHERE id = ?").get(user.id),
    credentials: sqlite.prepare("SELECT id, user_id FROM credentials WHERE user_id = ? ORDER BY id").all(user.id),
    sessions: sqlite.prepare("SELECT token_hash, credential_id, user_id FROM sessions WHERE user_id = ? ORDER BY token_hash").all(user.id),
    claim: sqlite.prepare("SELECT token_hash, purpose, user_id, email FROM email_tokens WHERE token_hash = ?")
      .get(digestToken(disabledClaimToken))
  });
  const beforeDisabledClaim = claimSnapshot();
  sqlite.prepare("UPDATE users SET email = ? WHERE id = 'legacy-owner'").run(disabledClaimEmail);
  sqlite.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(user.id);
  const disabledSnapshot = claimSnapshot();
  const rejectedDisabledClaim = await post("/auth/email/claim/verify", { token: disabledClaimToken });
  assert.equal(rejectedDisabledClaim.status, 403);
  assert.deepEqual(await rejectedDisabledClaim.json(), { error: "This account is not active." });
  assert.equal(rejectedDisabledClaim.headers.get("set-cookie"), null);
  assert.deepEqual(claimSnapshot(), disabledSnapshot, "email claim does not change email, credentials, sessions, or token on a disabled account");
  assert.equal(disabledSnapshot.user.email, claimEmail);
  assert.equal(disabledSnapshot.user.status, "disabled", "claim verification cannot reactivate a disabled account");
  assert.equal(sqlite.prepare("SELECT email FROM users WHERE id = 'legacy-owner'").get().email, disabledClaimEmail,
    "the competing account keeps the address claimed after link issuance");
  assert.equal(disabledSnapshot.claim.email, disabledClaimEmail, "the claim stays available if the account is later restored");
  sqlite.prepare("UPDATE users SET email = 'owner@example.test' WHERE id = 'legacy-owner'").run();
  sqlite.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(user.id);

  const activeLoginOptions = await post("/auth/login/options", { email: claimEmail });
  assert.equal(activeLoginOptions.status, 200);
  const activeLoginAttempt = await activeLoginOptions.json();
  const activeLogin = await post("/auth/login/verify", {
    attemptId: activeLoginAttempt.attemptId,
    response: syntheticAuthentication(activeLoginAttempt.options.challenge, origin, "portfolio.example", response.id, response.testPrivateKey)
  });
  assert.equal(activeLogin.status, 200, "active accounts receive a session through the guarded insert");
  const activeLoginCookie = activeLogin.headers.get("set-cookie").match(/__Host-admin_session=([^;]+)/)[1];

  const maxPendingAccountLoginChallenges = 100;
  const challengeCapQueryPlan = sqlite.prepare(`EXPLAIN QUERY PLAN
    SELECT COUNT(*) FROM challenges WHERE user_id = ? AND purpose = 'login' AND expires_at > ?`).all(user.id, Date.now());
  assert.ok(challengeCapQueryPlan.some(step => step.detail?.includes("challenges_user_expiry")),
    "the account challenge count uses the existing user/expiry index");
  sqlite.prepare("DELETE FROM challenges WHERE user_id = ? AND purpose = 'login'").run(user.id);
  const seedLoginChallenge = sqlite.prepare(`INSERT INTO challenges
    (id, kind, challenge, expires_at, origin, rp_id, purpose, invite_hash, user_id)
    VALUES (?, 'authentication', ?, ?, ?, ?, 'login', '', ?)`);
  const seededChallenge = randomBytes(32).toString("base64url");
  for (let index = 0; index < maxPendingAccountLoginChallenges; index += 1) {
    const challengeId = index === 0 ? "account-login-slot-consume" : `account-login-slot-${index}`;
    const challenge = index === 0 ? seededChallenge : randomBytes(32).toString("base64url");
    seedLoginChallenge.run(challengeId, challenge, Date.now() + 5 * 60 * 1000, origin, "portfolio.example", user.id);
  }
  const cappedLoginOptions = await post("/auth/login/options", { email: claimEmail });
  assert.equal(cappedLoginOptions.status, 429, "the Worker refuses account-specific options at the outstanding-challenge cap");
  assert.deepEqual(await cappedLoginOptions.json(), { error: "Too many pending passkey attempts." });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = ? AND purpose = 'login' AND expires_at > ?")
    .get(user.id, Date.now()).total, maxPendingAccountLoginChallenges, "rejected options do not add a D1 challenge row");

  const challengeCounter = sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter;
  const consumedCappedChallenge = await post("/auth/login/verify", {
    attemptId: "account-login-slot-consume",
    response: syntheticAuthentication(seededChallenge, origin, "portfolio.example", response.id, response.testPrivateKey, challengeCounter + 1)
  });
  assert.equal(consumedCappedChallenge.status, 200, "a valid login consumes an outstanding challenge slot");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = ? AND purpose = 'login' AND expires_at > ?")
    .get(user.id, Date.now()).total, maxPendingAccountLoginChallenges - 1);
  assert.equal((await post("/auth/login/options", { email: claimEmail })).status, 200,
    "consuming an outstanding challenge admits another login attempt");

  sqlite.prepare("UPDATE challenges SET expires_at = ? WHERE id = ?").run(Date.now() - 1, "account-login-slot-1");
  assert.equal((await post("/auth/login/options", { email: claimEmail })).status, 200,
    "expired challenges free their account-specific slots");

  const otherAccountEmail = "owner-fixture@example.test";
  sqlite.prepare("UPDATE users SET email = ? WHERE id = 'legacy-owner'").run(otherAccountEmail);
  assert.equal((await post("/auth/login/options", { email: otherAccountEmail })).status, 200,
    "a full account-specific challenge set does not block another user from the same origin");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = 'legacy-owner' AND purpose = 'login'").get().total, 1);

  const discoverableAtAccountCap = await post("/auth/login/options", { discoverable: true });
  assert.equal(discoverableAtAccountCap.status, 200, "account-specific limits do not impose a shared discoverable-login cap");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = '' AND purpose = 'discover'").get().total, 1);

  const freedChallengeId = sqlite.prepare("SELECT id FROM challenges WHERE user_id = ? AND purpose = 'login' LIMIT 1").get(user.id).id;
  sqlite.prepare("DELETE FROM challenges WHERE id = ?").run(freedChallengeId);
  const concurrentLoginOptions = await Promise.all(Array.from({ length: 5 }, () => post("/auth/login/options", { email: claimEmail })));
  assert.deepEqual(concurrentLoginOptions.map(result => result.status).sort((a, b) => a - b), [200, 429, 429, 429, 429],
    "the conditional insert keeps concurrent requests within the outstanding account cap");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges WHERE user_id = ? AND purpose = 'login' AND expires_at > ?")
    .get(user.id, Date.now()).total, maxPendingAccountLoginChallenges);
  sqlite.prepare("DELETE FROM challenges WHERE user_id = ? AND purpose = 'login'").run(user.id);

  const rejectedLoginOptions = await post("/auth/login/options", { email: claimEmail });
  assert.equal(rejectedLoginOptions.status, 200);
  const rejectedLoginAttempt = await rejectedLoginOptions.json();
  const counterBeforeRejectedLogin = sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter;
  const sessionsBeforeRejectedLogin = sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?").get(user.id).total;
  const rejectedLogin = await post("/auth/login/verify", {
    attemptId: rejectedLoginAttempt.attemptId,
    response: syntheticAuthentication(rejectedLoginAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeRejectedLogin + 1, null, 0x01)
  });
  assert.equal(rejectedLogin.status, 401, "a cryptographically valid assertion without user verification is rejected");
  assert.deepEqual(await rejectedLogin.json(), { error: "Passkey sign-in could not be verified." });
  assert.equal(rejectedLogin.headers.get("set-cookie"), null, "rejected sign-in must not issue a session cookie");
  assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter,
    counterBeforeRejectedLogin, "rejected sign-in must not advance the credential counter");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?").get(user.id).total,
    sessionsBeforeRejectedLogin, "rejected sign-in must not create a session");
  const rejectedLoginRetry = await post("/auth/login/verify", {
    attemptId: rejectedLoginAttempt.attemptId,
    response: syntheticAuthentication(rejectedLoginAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeRejectedLogin + 1, null, 0x01)
  });
  assert.equal(rejectedLoginRetry.status, 400, "failed Worker sign-in consumes its challenge");
  assert.deepEqual(await rejectedLoginRetry.json(), { error: "The sign-in attempt expired. Try again." });

  const mismatchedHandleOptions = await post("/auth/login/options", { discoverable: true });
  assert.equal(mismatchedHandleOptions.status, 200);
  const mismatchedHandleAttempt = await mismatchedHandleOptions.json();
  const counterBeforeMismatchedHandle = sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter;
  const sessionsBeforeMismatchedHandle = sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total;
  const mismatchedHandleLogin = await post("/auth/login/verify", {
    attemptId: mismatchedHandleAttempt.attemptId,
    response: syntheticAuthentication(mismatchedHandleAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeMismatchedHandle + 1,
      Buffer.from("legacy-owner").toString("base64url"))
  });
  assert.equal(mismatchedHandleLogin.status, 401, "discoverable login rejects a credential paired with another active account's handle");
  assert.deepEqual(await mismatchedHandleLogin.json(), { error: "Use account-specific sign-in for this passkey." });
  assert.equal(mismatchedHandleLogin.headers.get("set-cookie"), null, "mismatched userHandle must not issue a session cookie");
  assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter,
    counterBeforeMismatchedHandle, "mismatched userHandle must not advance the credential counter");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total,
    sessionsBeforeMismatchedHandle, "mismatched userHandle must not create a session");
  const mismatchedHandleRetry = await post("/auth/login/verify", {
    attemptId: mismatchedHandleAttempt.attemptId,
    response: syntheticAuthentication(mismatchedHandleAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeMismatchedHandle + 1,
      Buffer.from("legacy-owner").toString("base64url"))
  });
  assert.equal(mismatchedHandleRetry.status, 400, "failed discoverable login consumes its challenge");
  assert.deepEqual(await mismatchedHandleRetry.json(), { error: "The sign-in attempt expired. Try again." });

  const missingHandleOptions = await post("/auth/login/options", { discoverable: true });
  assert.equal(missingHandleOptions.status, 200);
  const missingHandleAttempt = await missingHandleOptions.json();
  const counterBeforeMissingHandle = sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter;
  const sessionsBeforeMissingHandle = sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total;
  const missingHandleLogin = await post("/auth/login/verify", {
    attemptId: missingHandleAttempt.attemptId,
    response: syntheticAuthentication(missingHandleAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeMissingHandle + 1)
  });
  assert.equal(missingHandleLogin.status, 401, "discoverable login rejects a credential without its account handle");
  assert.deepEqual(await missingHandleLogin.json(), { error: "Use account-specific sign-in for this passkey." });
  assert.equal(missingHandleLogin.headers.get("set-cookie"), null, "missing userHandle must not issue a session cookie");
  assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter,
    counterBeforeMissingHandle, "missing userHandle must not advance the credential counter");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total,
    sessionsBeforeMissingHandle, "missing userHandle must not create a session");
  const missingHandleRetry = await post("/auth/login/verify", {
    attemptId: missingHandleAttempt.attemptId,
    response: syntheticAuthentication(missingHandleAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeMissingHandle + 1)
  });
  assert.equal(missingHandleRetry.status, 400, "failed discoverable login without a handle consumes its challenge");
  assert.deepEqual(await missingHandleRetry.json(), { error: "The sign-in attempt expired. Try again." });

  const deactivationOptions = await post("/auth/login/options", { email: claimEmail });
  assert.equal(deactivationOptions.status, 200);
  const deactivationAttempt = await deactivationOptions.json();
  const counterBeforeDeactivation = sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(response.id, user.id).counter;
  sqlite.prepare("UPDATE users SET status = 'pending' WHERE id = ?").run(user.id);
  const deactivatedSignIn = await post("/auth/login/verify", {
    attemptId: deactivationAttempt.attemptId,
    response: syntheticAuthentication(deactivationAttempt.options.challenge, origin, "portfolio.example", response.id, response.testPrivateKey,
      counterBeforeDeactivation + 1)
  });
  assert.equal(deactivatedSignIn.status, 401);
  assert.deepEqual(await deactivatedSignIn.json(), { error: "This account is unavailable." });
  const discoverableOptions = await post("/auth/login/options", { discoverable: true });
  assert.equal(discoverableOptions.status, 200);
  const discoverableAttempt = await discoverableOptions.json();
  const deactivatedDiscoverableSignIn = await post("/auth/login/verify", {
    attemptId: discoverableAttempt.attemptId,
    response: syntheticAuthentication(discoverableAttempt.options.challenge, origin, "portfolio.example",
      response.id, response.testPrivateKey, counterBeforeDeactivation + 1, Buffer.from(user.id).toString("base64url"))
  });
  assert.equal(deactivatedDiscoverableSignIn.status, 401);
  assert.deepEqual(await deactivatedDiscoverableSignIn.json(), { error: "This account is unavailable." });
  const inactiveSessionLogout = await post("/auth/logout", {}, activeLoginCookie);
  assert.equal(inactiveSessionLogout.status, 401);
  assert.deepEqual(await inactiveSessionLogout.json(), { error: "Sign in with a passkey to continue." });

  sqlite.prepare("DELETE FROM email_send_limits WHERE action IN ('signup-email', 'signup-ip')").run();
  const raceEmail = "race-signup@example.test";
  const emailCountBeforeRace = emails.length;
  const raceRequests = await Promise.all([
    post("/auth/signup", { email: raceEmail, displayName: "First request" }),
    post("/auth/signup", { email: raceEmail, displayName: "Second request" })
  ]);
  assert.ok(raceRequests.every((response) => response.status === 200 || response.status === 409),
    "concurrent signup returns success/conflict instead of an internal error: " + raceRequests.map((response) => response.status));
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = ? AND status = 'pending'").get(raceEmail).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE email = ? AND purpose = 'verify'").get(raceEmail).total, 1);
  const raceMessages = emails.slice(emailCountBeforeRace);
  assert.ok(raceMessages.length >= 1);
  const raceVerifications = await Promise.all(raceMessages.map((message) => {
    const token = decodeURIComponent(message.text.split("#verify=")[1]);
    return post("/auth/signup/verify", { token });
  }));
  assert.equal(raceVerifications.filter((response) => response.status === 200).length, 1,
    "only the currently persisted concurrent signup verification link can be redeemed");

  const registrationCapToken = "worker-registration-cap-invite";
  sqlite.prepare("INSERT INTO credentials VALUES (?, 'fixture', 0, '[]', 'Extra device', '2026-12-11', 'singleDevice', 0, ?)")
    .run("worker-extra-passkey", user.id);
  sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, ?)")
    .run(digestToken(registrationCapToken), Date.now() + 60_000, user.id);
  const workerPasskeyLimit = await post("/auth/register/options", { inviteToken: registrationCapToken });
  assert.equal(workerPasskeyLimit.status, 409);
  assert.deepEqual(await workerPasskeyLimit.json(), { error: "This account already has the maximum number of passkeys." });

  const delayedUserId = "delayed-registration-user";
  const delayedInviteToken = "worker-delayed-registration-invite";
  sqlite.prepare("INSERT INTO users (id, display_name, status, created_at) VALUES (?, 'Delayed invite', 'active', ?)")
    .run(delayedUserId, new Date().toISOString());
  sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, ?)")
    .run(digestToken(delayedInviteToken), Date.now() + 60_000, delayedUserId);
  let releaseBody;
  let bodyRead;
  const waitingForBodyRead = new Promise(resolve => { bodyRead = resolve; });
  const delayedBody = new ReadableStream({
    start(controller) { releaseBody = controller; },
    pull() { bodyRead(); }
  });
  const delayedOptionsPromise = worker.fetch(new Request(origin + "/auth/register/options", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: delayedBody, duplex: "half"
  }), { DB });
  await waitingForBodyRead;
  const firstOptions = await post("/auth/register/options", { inviteToken: delayedInviteToken });
  assert.equal(firstOptions.status, 200);
  const firstAttempt = await firstOptions.json();
  const firstRegistration = await post("/auth/register/verify", {
    attemptId: firstAttempt.attemptId,
    response: syntheticRegistration(firstAttempt.options.challenge, origin, "portfolio.example")
  });
  assert.equal(firstRegistration.status, 200, "the first registration consumes the invitation");
  releaseBody.enqueue(new TextEncoder().encode(JSON.stringify({ inviteToken: delayedInviteToken })));
  releaseBody.close();
  const delayedOptions = await delayedOptionsPromise;
  assert.equal(delayedOptions.status, 403, "the Worker reads current grant state after parsing the delayed body");
  assert.deepEqual(await delayedOptions.json(), { error: "The invitation is invalid or expired." });

  sqlite.prepare("DELETE FROM sessions WHERE user_id = 'legacy-owner'").run();
  sqlite.prepare("DELETE FROM credentials WHERE user_id = 'legacy-owner'").run();
  sqlite.prepare("UPDATE users SET status = 'active' WHERE id = 'legacy-owner'").run();
  const setupToken = "setup-token-for-concurrent-initial-setup";
  const setupPost = (path, body) => worker.fetch(new Request(origin + path, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
  }), { DB, AUTH_SETUP_TOKEN: setupToken });
  const firstSetupOptions = await setupPost("/auth/register/options", { setupToken });
  const secondSetupOptions = await setupPost("/auth/register/options", { setupToken });
  const thirdSetupOptions = await setupPost("/auth/register/options", { setupToken });
  assert.equal(firstSetupOptions.status, 200);
  assert.equal(secondSetupOptions.status, 200);
  assert.equal(thirdSetupOptions.status, 200);
  const firstSetupAttempt = await firstSetupOptions.json();
  const secondSetupAttempt = await secondSetupOptions.json();
  const thirdSetupAttempt = await thirdSetupOptions.json();
  const firstSetup = await setupPost("/auth/register/verify", {
    attemptId: firstSetupAttempt.attemptId,
    response: syntheticRegistration(firstSetupAttempt.options.challenge, origin, "portfolio.example")
  });
  assert.equal(firstSetup.status, 200);
  const secondSetup = await setupPost("/auth/register/verify", {
    attemptId: secondSetupAttempt.attemptId,
    response: syntheticRegistration(secondSetupAttempt.options.challenge, origin, "portfolio.example")
  });
  assert.equal(secondSetup.status, 409);
  assert.deepEqual(await secondSetup.json(), { error: "Initial passkey setup has already been completed." });

  const ownerCookie = firstSetup.headers.get("set-cookie").match(/__Host-admin_session=([^;]+)/)[1];
  const inviteRequest = worker.fetch(new Request(origin + "/auth/invites", {
    method: "POST", headers: { origin, "content-type": "application/json", cookie: "__Host-admin_session=" + ownerCookie }, body: "{}"
  }), { DB, AUTH_SETUP_TOKEN: setupToken });
  const inviteResponse = await inviteRequest;
  assert.equal(inviteResponse.status, 200);
  const invitation = await inviteResponse.json();
  const inviteOptions = await setupPost("/auth/register/options", { inviteToken: invitation.token });
  assert.equal(inviteOptions.status, 200);
  const inviteAttempt = await inviteOptions.json();
  const invitedPasskey = await setupPost("/auth/register/verify", {
    attemptId: inviteAttempt.attemptId,
    response: syntheticRegistration(inviteAttempt.options.challenge, origin, "portfolio.example")
  });
  assert.equal(invitedPasskey.status, 200, "the invite adds the second permitted passkey");

  const staleSetupAtCapacity = await setupPost("/auth/register/verify", {
    attemptId: thirdSetupAttempt.attemptId,
    response: syntheticRegistration(thirdSetupAttempt.options.challenge, origin, "portfolio.example")
  });
  assert.equal(staleSetupAtCapacity.status, 409);
  assert.deepEqual(await staleSetupAtCapacity.json(), { error: "This passkey cannot be added to the account." });
});
