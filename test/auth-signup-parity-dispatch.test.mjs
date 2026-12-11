/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/auth-signup-parity-dispatch.test.mjs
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
const activeAccount = { id: "signup-active-user", email: "active@example.test", displayName: "Existing", status: "active" };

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

test("Node and Worker keep signup generic when email delivery fails", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-signup-parity-"));
  const authFile = join(directory, "auth.json");
  writeFileSync(authFile, JSON.stringify({ users: [activeAccount], credentials: [], invites: [], emailTokens: [] }));
  const nodeDeliveries = [];
  const server = createServer({
    dataDir: directory,
    emailSender: async message => {
      nodeDeliveries.push(message.to);
      throw new Error("Synthetic email provider failure");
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
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(activeAccount.id, activeAccount.email, activeAccount.displayName, "2026-12-11T00:00:00.000Z");
  const workerDeliveries = [];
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
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => statement.run());
        sqlite.exec("COMMIT");
        return results.map(result => ({ meta: { changes: result.changes } }));
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const environment = {
    DB,
    EMAIL_DELIVERY: {
      async fetch(request) {
        workerDeliveries.push((await request.json()).to);
        return new Response(null, { status: 503 });
      }
    }
  };

  const request = async email => {
    const body = { email, displayName: "Signup fixture" };
    const nodeResult = await fetch(origin + "/auth/signup", {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
    }).then(result);
    const workerResult = await worker.fetch(new Request(origin + "/auth/signup", {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
    }), environment).then(result);
    const generic = { status: 200, body: { ok: true } };
    assert.deepEqual(nodeResult, generic, `Node keeps ${email} response generic`);
    assert.deepEqual(workerResult, generic, `Worker keeps ${email} response generic`);
  };

  await request("unknown@example.test");
  await request(activeAccount.email);

  assert.deepEqual(nodeDeliveries, ["unknown@example.test"], "Node attempts delivery only for the unregistered address");
  assert.deepEqual(workerDeliveries, ["unknown@example.test"], "Worker attempts delivery only for the unregistered address");
  const nodeState = JSON.parse(readFileSync(authFile, "utf8"));
  assert.equal(nodeState.users.some(user => user.email === "unknown@example.test"), false, "Node removes failed pending signup");
  assert.equal(nodeState.emailTokens.some(item => item.email === "unknown@example.test" && item.purpose === "verify"), false);
  assert.equal(nodeState.users.find(user => user.email === activeAccount.email)?.status, "active");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = 'unknown@example.test'").get().total, 0,
    "Worker removes failed pending signup");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE email = 'unknown@example.test' AND purpose = 'verify'").get().total, 0);
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(activeAccount.email).status, "active");
});
