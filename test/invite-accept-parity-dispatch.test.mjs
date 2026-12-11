/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/invite-accept-parity-dispatch.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const ownerId = "invite-race-owner";
const invitedEmail = "single-invitee@example.test";
const invitationToken = "one-use-invitation-token";
const now = Date.now();
const hash = value => createHash("sha256").update(value).digest("hex");

function nodePost(port, pathname, body) {
  return fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: "POST",
    headers: {
      origin: `http://127.0.0.1:${port}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

async function nodeResult(response) {
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test("Node and Worker agree when two requests concurrently redeem one invitation", async t => {
  const directory = mkdtempSync(join(tmpdir(), "invite-accept-race-"));
  const authFile = join(directory, "auth.json");
  const nodeState = {
    users: [{ id: ownerId, email: "owner@example.test", displayName: "Owner", status: "active" }],
    credentials: [],
    invites: [],
    emailTokens: [{
      hash: hash(invitationToken), purpose: "invite", userId: ownerId,
      email: invitedEmail, expiresAt: now + 60_000, createdAt: now
    }]
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  const nodeServer = createServer({ dataDir: directory });
  const port = await new Promise((resolve, reject) => {
    nodeServer.once("error", reject);
    nodeServer.listen(0, "127.0.0.1", () => {
      const value = nodeServer.address().port;
      nodeServer.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => nodeServer.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const nodeResponses = await Promise.all([
    nodePost(port, "/auth/invites/accept", { token: invitationToken }),
    nodePost(port, "/auth/invites/accept", { token: invitationToken })
  ]);
  const nodeResults = await Promise.all(nodeResponses.map(nodeResult));
  const nodeSuccesses = nodeResults.filter(result => result.status === 200);
  const nodeFailures = nodeResults.filter(result => result.status !== 200);
  assert.equal(nodeSuccesses.length, 1);
  assert.equal(nodeFailures.length, 1);
  assert.equal(nodeFailures[0].status, 400);
  assert.deepEqual(nodeFailures[0].body, { error: "The invitation is invalid or expired." });
  assert.equal(typeof nodeSuccesses[0].body.enrollmentToken, "string");
  const persistedNodeState = JSON.parse(readFileSync(authFile, "utf8"));
  assert.equal(persistedNodeState.users.filter(user => user.email === invitedEmail).length, 1);
  assert.equal(persistedNodeState.emailTokens.filter(item => item.userId !== ownerId && item.purpose === "enroll").length, 1);
  assert.equal(persistedNodeState.emailTokens.filter(item => item.hash === hash(invitationToken) && item.purpose === "invite").length, 0);

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(ownerId, "owner@example.test", "Owner", new Date(now).toISOString());
  sqlite.prepare(`INSERT INTO email_tokens
    (token_hash, purpose, user_id, email, display_name, expires_at, created_at)
    VALUES (?, 'invite', ?, ?, 'Invitee', ?, ?)`)
    .run(hash(invitationToken), ownerId, invitedEmail, now + 60_000, now);

  let releaseInviteReads;
  const inviteReadsReady = new Promise(resolve => { releaseInviteReads = resolve; });
  let inviteReadCount = 0;
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: async () => {
            if (query.includes("SELECT user_id, email FROM email_tokens") && query.includes("purpose = 'invite'")) {
              const row = statement.get(...values) ?? null;
              inviteReadCount += 1;
              if (inviteReadCount === 2) releaseInviteReads();
              await inviteReadsReady;
              return row;
            }
            return statement.get(...values) ?? null;
          },
          all: () => ({ results: statement.all(...values) }),
          run: () => {
            const result = statement.run(...values);
            return { meta: { changes: result.changes } };
          }
        };
      } };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => statement.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const origin = "https://portfolio.example";
  const workerPost = () => worker.fetch(new Request(origin + "/auth/invites/accept", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ token: invitationToken })
  }), { DB });
  const workerResponses = await Promise.all([workerPost(), workerPost()]);
  const workerResults = await Promise.all(workerResponses.map(nodeResult));
  const workerSuccesses = workerResults.filter(result => result.status === 200);
  const workerFailures = workerResults.filter(result => result.status !== 200);

  assert.equal(workerSuccesses.length, 1);
  assert.equal(workerFailures.length, 1);
  assert.equal(workerFailures[0].status, nodeFailures[0].status);
  assert.deepEqual(workerFailures[0].body, nodeFailures[0].body);
  assert.equal(typeof workerSuccesses[0].body.enrollmentToken, "string");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM users WHERE email = ?").get(invitedEmail).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE user_id != ? AND purpose = 'enroll'").get(ownerId).total, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM email_tokens WHERE token_hash = ? AND purpose = 'invite'").get(hash(invitationToken)).total, 0);
});
