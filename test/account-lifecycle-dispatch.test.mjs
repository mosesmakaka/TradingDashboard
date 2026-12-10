import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../worker.mjs";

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
