/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/auth-recovery-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const accounts = [
  { id: "recovery-active-user", email: "active@example.test", displayName: "Active", status: "active" },
  { id: "recovery-disabled-user", email: "disabled@example.test", displayName: "Disabled", status: "disabled" }
];

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.setAllowedHosts(["127.0.0.1:" + port]);
      resolve(port);
    });
  });
}

async function result(response) {
  return { status: response.status, body: await response.json() };
}

test("Node and Worker hide recovery-request account state and only mail active accounts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-recovery-parity-"));
  const authFile = join(directory, "auth.json");
  writeFileSync(authFile, JSON.stringify({ users: accounts, credentials: [], invites: [], emailTokens: [] }));
  const nodeEmails = [];
  let failRecoveryDelivery = false;
  const server = createServer({
    dataDir: directory,
    emailSender: async message => {
      nodeEmails.push(message);
      if (failRecoveryDelivery) throw new Error("Synthetic provider outage");
    }
  });
  const port = await listen(server);
  const origin = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const insertUser = sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, ?, ?)");
  for (const account of accounts) {
    insertUser.run(account.id, account.email, account.displayName, account.status, "2026-12-11T00:00:00.000Z");
  }
  const workerEmails = [];
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => ({ meta: { changes: statement.run(...values).changes } })
        };
      } };
    }
  };
  const environment = {
    DB,
    EMAIL_DELIVERY: {
      async fetch(request) {
        workerEmails.push(await request.json());
        if (failRecoveryDelivery) return new Response(null, { status: 503 });
        return new Response(null, { status: 200 });
      }
    }
  };

  for (const email of ["unknown@example.test", "disabled@example.test", "active@example.test"]) {
    const nodeResult = await fetch(`http://127.0.0.1:${port}/auth/recovery/request`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email })
    }).then(result);
    const workerResult = await worker.fetch(new Request(origin + "/auth/recovery/request", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ email })
    }), environment).then(result);
    const expected = { status: 200, body: { ok: true } };
    assert.deepEqual(nodeResult, expected, `Node response for ${email} is non-enumerating`);
    assert.deepEqual(workerResult, expected, `Worker response for ${email} is non-enumerating`);
  }

  const nodeState = JSON.parse(readFileSync(authFile, "utf8"));
  assert.equal(nodeState.emailTokens.filter(item => item.purpose === "recover").length, 1);
  const successfulNodeToken = nodeState.emailTokens.find(item => item.purpose === "recover");
  assert.equal(successfulNodeToken?.userId, "recovery-active-user");
  assert.deepEqual(nodeEmails.map(message => message.to), ["active@example.test"]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE purpose = 'recover'").get().total, 1);
  const successfulWorkerToken = sqlite.prepare("SELECT token_hash, user_id FROM email_tokens WHERE purpose = 'recover'").get();
  assert.equal(successfulWorkerToken.user_id, "recovery-active-user");
  assert.deepEqual(workerEmails.map(message => message.to), ["active@example.test"]);

  failRecoveryDelivery = true;
  const nodeDeliveryFailure = await fetch(`http://127.0.0.1:${port}/auth/recovery/request`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: "active@example.test" })
  }).then(result);
  const workerDeliveryFailure = await worker.fetch(new Request(origin + "/auth/recovery/request", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: "active@example.test" })
  }), environment).then(result);
  assert.deepEqual(nodeDeliveryFailure, { status: 200, body: { ok: true } }, "Node hides provider failure from the caller");
  assert.deepEqual(workerDeliveryFailure, nodeDeliveryFailure, "Worker preserves the non-enumerating response on provider failure");
  assert.equal(JSON.parse(readFileSync(authFile, "utf8")).emailTokens.filter(item => item.purpose === "recover").length, 1,
    "Node removes the undelivered recovery token");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE purpose = 'recover'").get().total, 1,
    "Worker removes the undelivered recovery token");
  assert.deepEqual(nodeEmails.map(message => message.to), ["active@example.test", "active@example.test"],
    "Node attempted delivery for both active-account requests");
  assert.deepEqual(workerEmails.map(message => message.to), ["active@example.test", "active@example.test"],
    "Worker attempted delivery for both active-account requests");
  assert.equal(JSON.parse(readFileSync(authFile, "utf8")).emailTokens.find(item => item.purpose === "recover")?.hash,
    successfulNodeToken.hash, "the earlier successful Node recovery grant remains unchanged");
  assert.deepEqual(sqlite.prepare("SELECT token_hash, user_id FROM email_tokens WHERE purpose = 'recover'").get(),
    successfulWorkerToken, "the earlier successful Worker recovery grant remains unchanged");
});
