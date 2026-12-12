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
import fs from "node:fs";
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

test("Node and Worker recover signup after both delivery and cleanup fail", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-signup-cleanup-failure-"));
  const authFile = join(directory, "auth.json");
  const email = "cleanup-retry@example.test";
  writeFileSync(authFile, JSON.stringify({ users: [activeAccount], credentials: [], invites: [], emailTokens: [] }));

  const originalRenameSync = fs.renameSync;
  let failNextNodeAuthRename = false;
  fs.renameSync = (source, destination, ...args) => {
    if (failNextNodeAuthRename && destination === authFile) {
      failNextNodeAuthRename = false;
      throw new Error("Injected auth cleanup rename failure");
    }
    return originalRenameSync.call(fs, source, destination, ...args);
  };
  t.after(() => { fs.renameSync = originalRenameSync; });
  const nodeMessages = [];
  let nodeDeliveryCount = 0;
  const server = createServer({
    dataDir: directory,
    emailSender: async message => {
      nodeMessages.push(message);
      if (message.to === email && nodeDeliveryCount++ === 0) {
        failNextNodeAuthRename = true;
        throw new Error("Synthetic email provider failure");
      }
    }
  });
  const port = await listen(server);
  const origin = `http://127.0.0.1:${port}`;

  const sqlite = new DatabaseSync(":memory:");
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(activeAccount.id, activeAccount.email, activeAccount.displayName, "2026-12-11T00:00:00.000Z");

  const workerMessages = [];
  let failWorkerCleanupBatch = false;
  let workerDeliveryCount = 0;
  const DB = {
    prepare(query) {
      return { query, bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          query,
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => ({ meta: { changes: statement.run(...values).changes } })
        };
      } };
    },
    batch(statements) {
      const cleanupBatch = statements.some(statement => statement.query.includes("DELETE FROM email_tokens WHERE token_hash = ?"));
      if (failWorkerCleanupBatch && cleanupBatch) {
        failWorkerCleanupBatch = false;
        throw new Error("Injected signup cleanup batch failure");
      }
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
        const message = await request.json();
        workerMessages.push(message);
        if (message.to === email && workerDeliveryCount++ === 0) {
          failWorkerCleanupBatch = true;
          return new Response(null, { status: 503 });
        }
        return new Response(null, { status: 200 });
      }
    }
  };
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const submit = async (runtime, path, body) => {
    const response = runtime === "node"
      ? await fetch(origin + path, {
        method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
      })
      : await worker.fetch(new Request(origin + path, {
        method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
      }), environment);
    return result(response);
  };
  const generic = { status: 200, body: { ok: true } };
  const firstNode = await submit("node", "/auth/signup", { email, displayName: "Retry fixture" });
  const firstWorker = await submit("worker", "/auth/signup", { email, displayName: "Retry fixture" });
  assert.deepEqual(firstNode, generic, "Node does not expose either provider or cleanup failure");
  assert.deepEqual(firstWorker, generic, "Worker does not expose either provider or cleanup failure");

  const nodeAfterFailedCleanup = JSON.parse(readFileSync(authFile, "utf8"));
  const nodePending = nodeAfterFailedCleanup.users.find(user => user.email === email);
  const nodeOrphanedVerification = nodeAfterFailedCleanup.emailTokens.filter(item => item.email === email && item.purpose === "verify");
  assert.equal(nodePending?.status, "pending", "Node leaves the account pending when cleanup cannot be persisted");
  assert.equal(nodeOrphanedVerification.length, 1, "Node leaves the one-time verification record until retry/expiry");
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(email)?.status, "pending",
    "Worker leaves the account pending when cleanup batch fails");
  const workerOrphanedVerification = sqlite.prepare("SELECT token_hash FROM email_tokens WHERE email = ? AND purpose = 'verify'").all(email);
  assert.equal(workerOrphanedVerification.length, 1, "Worker leaves the one-time verification record until retry/expiry");

  const retryNode = await submit("node", "/auth/signup", { email, displayName: "Retry fixture" });
  const retryWorker = await submit("worker", "/auth/signup", { email, displayName: "Retry fixture" });
  assert.deepEqual(retryNode, generic, "Node keeps the resend response generic");
  assert.deepEqual(retryWorker, generic, "Worker keeps the resend response generic");
  assert.equal(nodeMessages.length, 2, "Node attempts both the failed delivery and the resend");
  assert.equal(workerMessages.length, 2, "Worker attempts both the failed delivery and the resend");
  assert.deepEqual(nodeMessages.map(message => message.to), [email, email]);
  assert.deepEqual(workerMessages.map(message => message.to), [email, email]);
  const nodeAfterResend = JSON.parse(readFileSync(authFile, "utf8"));
  const currentNodeVerification = nodeAfterResend.emailTokens.filter(item => item.email === email && item.purpose === "verify");
  const currentWorkerVerification = sqlite.prepare("SELECT token_hash FROM email_tokens WHERE email = ? AND purpose = 'verify'").all(email);
  assert.equal(currentNodeVerification.length, 1, "Node resend replaces stale verification records with one current token");
  assert.equal(currentWorkerVerification.length, 1, "Worker resend replaces stale verification records with one current token");

  const verificationToken = message => {
    const link = message.text.match(/https?:\/\/\S+/)?.[0];
    assert.ok(link, "verification email contains a link");
    const hash = new URL(link).hash;
    assert.match(hash, /^#verify=/);
    return decodeURIComponent(hash.slice("#verify=".length));
  };
  const nodeToken = verificationToken(nodeMessages.at(-1));
  const workerToken = verificationToken(workerMessages.at(-1));
  const staleNodeToken = verificationToken(nodeMessages[0]);
  const staleWorkerToken = verificationToken(workerMessages[0]);
  assert.notEqual(nodeToken, staleNodeToken, "Node resend replaces the failed-delivery token");
  assert.notEqual(workerToken, staleWorkerToken, "Worker resend replaces the failed-delivery token");
  assert.deepEqual(await submit("node", "/auth/signup/verify", { token: staleNodeToken }), {
    status: 400, body: { error: "The verification link is invalid or expired." }
  }, "Node rejects the stale link after resend");
  assert.deepEqual(await submit("worker", "/auth/signup/verify", { token: staleWorkerToken }), {
    status: 400, body: { error: "The verification link is invalid or expired." }
  }, "Worker rejects the stale link after resend");
  const nodeVerified = await submit("node", "/auth/signup/verify", { token: nodeToken });
  const workerVerified = await submit("worker", "/auth/signup/verify", { token: workerToken });
  assert.equal(nodeVerified.status, 200, "Node accepts the resend link");
  assert.equal(workerVerified.status, 200, "Worker accepts the resend link");
  assert.match(nodeVerified.body.enrollmentToken, /^[A-Za-z0-9_-]{32,}$/);
  assert.match(workerVerified.body.enrollmentToken, /^[A-Za-z0-9_-]{32,}$/);
  assert.equal(JSON.parse(readFileSync(authFile, "utf8")).users.find(user => user.email === email)?.status, "active");
  assert.equal(sqlite.prepare("SELECT status FROM users WHERE email = ?").get(email)?.status, "active");
});
