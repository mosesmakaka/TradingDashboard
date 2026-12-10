/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/mobile-auth.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mobileAuth } from "../scripts/mobile-auth.mjs";
import worker from "../worker.mjs";

test("mobile handoff requires the original verifier and consumes the grant exactly once", async t => {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const name of ["0001_initial", "0002_multi_user"]) {
    sql.exec(readFileSync(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8"));
  }
  sql.exec("INSERT INTO credentials VALUES ('key','public',0,'[]','test','today','',0,'legacy-owner')");
  const random = () => randomBytes(32).toString("base64url");
  const hash = (value, encoding) => createHash("sha256").update(value).digest(encoding);
  const origin = "https://worker.example";
  let issued = 0;
  const handlers = {
    db: (_, query, ...args) => ({ first: () => sql.prepare(query).get(...args), run: () => sql.prepare(query).run(...args) }),
    token: random, digest: value => hash(value, "hex"), bodyJson: req => req.json(),
    session: () => ({ userId: "legacy-owner", credentialId: "key" }),
    createSession: (_, req, user, credential) => {
      assert.deepEqual([user, credential], ["legacy-owner", "key"]); issued++; return "test=value";
    },
    json: (status, body, headers) => Response.json(body, { status, headers })
  };
  const call = (route, body) => {
    const url = new URL("/auth/mobile/" + route, origin);
    return mobileAuth(new Request(url, { method: "POST", headers: { origin }, body: JSON.stringify(body) }), {}, url, handlers);
  };
  const verifier = random(), state = random(), challenge = hash(verifier, "base64url");
  async function issue() {
    const response = await call("code", { challenge, state });
    const url = new URL((await response.json()).callback);
    assert.equal(url.searchParams.get("state"), state);
    return url.searchParams.get("code");
  }
  const code = await issue();
  assert.equal((await call("exchange", { code, verifier: random() })).status, 401);
  assert.equal((await call("exchange", { code, verifier })).status, 200);
  assert.equal((await call("exchange", { code, verifier })).status, 401);
  const pending = await issue();
  sql.exec("UPDATE users SET status='disabled'");
  assert.equal((await call("exchange", { code: pending, verifier })).status, 401);
  assert.equal(issued, 1);
});

test("Worker mobile handoff preserves the iPhone callback and issues a secure session cookie", async t => {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const name of ["0001_initial", "0002_multi_user"]) {
    sql.exec(readFileSync(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8"));
  }
  const hash = value => createHash("sha256").update(value).digest("hex");
  const startingSession = randomBytes(32).toString("base64url");
  sql.prepare("INSERT INTO credentials VALUES ('iphone-passkey','public',0,'[]','iPhone','today','singleDevice',0,'legacy-owner')").run();
  sql.prepare("INSERT INTO sessions VALUES (?, 'iphone-passkey', ?, 'legacy-owner')").run(hash(startingSession), Date.now() + 60_000);
  const DB = {
    prepare(query) {
      return { bind(...args) {
        const statement = sql.prepare(query);
        return {
          first: () => statement.get(...args) ?? null,
          run: () => {
            const result = statement.run(...args);
            return { meta: { changes: result.changes } };
          },
          all: () => ({ results: statement.all(...args) })
        };
      } };
    }
  };
  const origin = "https://worker.example";
  const env = { DB };
  const request = (path, body, sessionToken = startingSession) => worker.fetch(new Request(origin + path, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      ...(sessionToken ? { cookie: "__Host-admin_session=" + sessionToken } : {})
    },
    body: JSON.stringify(body)
  }), env);
  const get = path => worker.fetch(new Request(origin + path), env);
  const token = () => randomBytes(32).toString("base64url");
  const verifier = token();
  const state = token();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorize = await get(`/auth/mobile/authorize?challenge=${challenge}&state=${state}`);
  assert.equal(authorize.status, 200);
  assert.match(await authorize.text(), /Sign in to Ziidi Assist/);
  assert.equal(authorize.headers.get("cache-control"), "no-store");
  const client = await get("/auth/mobile/client.js");
  assert.equal(client.status, 200);
  assert.match(await client.text(), /auth\/mobile\/code/);

  const unsigned = await request("/auth/mobile/code", { challenge, state }, "");
  assert.equal(unsigned.status, 401, "code issuance requires the existing account session");
  assert.equal(unsigned.headers.get("cache-control"), "no-store");

  const codeResponse = await request("/auth/mobile/code", { challenge, state });
  assert.equal(codeResponse.status, 200);
  const issued = await codeResponse.json();
  const callback = new URL(issued.callback);
  assert.equal(callback.protocol, "com.ziidiassist.portfolio:");
  assert.equal(callback.host, "auth");
  assert.equal(callback.pathname, "/finish");
  assert.equal(callback.searchParams.get("state"), state);
  const code = callback.searchParams.get("code");
  assert.match(code, /^[A-Za-z0-9_-]{43}$/);

  const wrongVerifier = await request("/auth/mobile/exchange", { code, verifier: token() }, "");
  assert.equal(wrongVerifier.status, 401);
  assert.deepEqual(await wrongVerifier.json(), { error: "Sign-in expired. Try again." });
  const exchange = await request("/auth/mobile/exchange", { code, verifier }, "");
  assert.equal(exchange.status, 200);
  assert.deepEqual(await exchange.json(), { ok: true });
  const cookie = exchange.headers.get("set-cookie");
  const [cookiePair, ...attributes] = cookie.split(";").map(part => part.trim());
  const [cookieName, sessionToken] = cookiePair.split("=", 2);
  const attributeMap = new Map(attributes.map(attribute => {
    const [name, ...value] = attribute.split("=");
    return [name.toLowerCase(), value.join("=")];
  }));
  assert.equal(cookieName, "__Host-admin_session");
  assert.match(sessionToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(attributeMap.get("path"), "/");
  assert.equal(attributeMap.has("httponly"), true);
  assert.equal(attributeMap.get("samesite"), "Strict");
  assert.equal(attributeMap.get("max-age"), "2592000");
  assert.equal(attributeMap.has("secure"), true);
  assert.equal(attributeMap.has("domain"), false, "the __Host cookie stays host-only");
  assert.equal(exchange.headers.get("cache-control"), "no-store");
  assert.equal(exchange.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"), true);
  assert.equal(exchange.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  const credentials = await worker.fetch(new Request(origin + "/auth/credentials", {
    headers: { cookie: "__Host-admin_session=" + sessionToken }
  }), env);
  assert.equal(credentials.status, 200, "the returned cookie authenticates a real Worker request");
  assert.deepEqual((await credentials.json()).credentials.map(item => item.id), ["iphone-passkey"]);

  const replay = await request("/auth/mobile/exchange", { code, verifier }, "");
  assert.equal(replay.status, 401, "the callback grant is consumed after one successful exchange");

  const pendingResponse = await request("/auth/mobile/code", { challenge, state });
  const pending = new URL((await pendingResponse.json()).callback).searchParams.get("code");
  sql.exec("UPDATE users SET status = 'disabled' WHERE id = 'legacy-owner'");
  const inactive = await request("/auth/mobile/exchange", { code: pending, verifier }, "");
  assert.equal(inactive.status, 401, "a disabled account cannot exchange a pending mobile grant");
  assert.equal(sql.prepare("SELECT COUNT(*) AS total FROM sessions").get().total, 2,
    "failed exchanges do not create an additional session");
});
