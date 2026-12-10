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
