/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/auth-login-parity-dispatch.test.mjs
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
import { request as httpRequest } from "node:http";
import test from "node:test";
import serverModule from "../server.js";
import worker from "../worker.mjs";

const { createServer } = serverModule;
const email = "login-race@example.test";
const userId = "login-race-user";
const credentialId = "login-race-passkey";
const loginBody = JSON.stringify({ email });

function nodeRequest(port, body, onRequest) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1", port, path: "/auth/login/options", method: "POST",
      headers: { origin: `http://127.0.0.1:${port}`, "content-type": "application/json", "content-length": Buffer.byteLength(body) }
    }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    request.on("error", reject);
    request.flushHeaders();
    onRequest(() => request.end(body));
  });
}

function nodePost(port, pathname, body, cookie = "") {
  return fetch(`http://127.0.0.1:${port}${pathname}`, {
    method: "POST",
    headers: {
      origin: `http://127.0.0.1:${port}`, "content-type": "application/json",
      ...(cookie ? { cookie } : {})
    },
    body: JSON.stringify(body)
  });
}

async function responseResult(response) {
  return { status: response.status, body: await response.json() };
}

function holdNodePost(server, port, pathname, body, cookie = "") {
  let entered;
  const requestEntered = new Promise(resolve => { entered = resolve; });
  server.once("request", entered);
  let releaseBody;
  const response = new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1", port, path: pathname, method: "POST",
      headers: {
        origin: `http://127.0.0.1:${port}`, "content-type": "application/json",
        "content-length": Buffer.byteLength(JSON.stringify(body)), ...(cookie ? { cookie } : {})
      }
    }, result => {
      const chunks = [];
      result.on("data", chunk => chunks.push(chunk));
      result.on("end", () => resolve({
        status: result.statusCode,
        headers: result.headers,
        body: JSON.parse(Buffer.concat(chunks).toString("utf8"))
      }));
    });
    request.on("error", reject);
    request.flushHeaders();
    releaseBody = () => request.end(JSON.stringify(body));
  });
  return { entered: requestEntered, release: () => releaseBody(), response };
}

test("Node and Worker reject targeted login options when the account is disabled during body parsing", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-login-race-"));
  const authFile = join(directory, "auth.json");
  const state = {
    users: [{ id: userId, email, displayName: "Race fixture", status: "active" }],
    credentials: [{ id: credentialId, userId, publicKey: "fixture", counter: 0, transports: [] }],
    invites: [], emailTokens: []
  };
  writeFileSync(authFile, JSON.stringify(state));
  let authenticationOptionsGenerated = 0;
  const server = createServer({
    dataDir: directory,
    webauthn: { generateAuthenticationOptions: async () => {
      authenticationOptionsGenerated += 1;
      return { challenge: "login-race-challenge" };
    } }
  });
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  let releaseNodeBody;
  const nodeEntered = new Promise(resolve => { releaseNodeBody = resolve; });
  server.once("request", releaseNodeBody);
  const nodeResultPromise = nodeRequest(port, loginBody, release => {
    nodeEntered.then(() => {
      const changed = { ...state, users: state.users.map(user => ({ ...user, status: "disabled" })) };
      writeFileSync(authFile, JSON.stringify(changed));
      release();
    });
  });
  const nodeResult = await nodeResultPromise;
  assert.equal(nodeResult.status, 401, "Node must re-read account status after the delayed request body arrives");
  const genericLoginError = { error: "Unable to start sign-in. If you have an account, request a recovery link." };
  assert.deepEqual(nodeResult.body, genericLoginError);

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(userId, email, "Race fixture", new Date().toISOString());
  sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, 'fixture', 0, '[]', 'Fixture', ?, 'singleDevice', 0, ?)`)
    .run(credentialId, new Date().toISOString(), userId);
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return { first: () => statement.get(...values) ?? null, all: () => ({ results: statement.all(...values) }) };
      } };
    }
  };
  let releaseWorkerBody;
  let workerReadingBody;
  const readingBody = new Promise(resolve => { workerReadingBody = resolve; });
  const heldBody = new ReadableStream({
    start(controller) { releaseWorkerBody = controller; },
    pull() { workerReadingBody(); }
  });
  const origin = "https://portfolio.example";
  const workerResultPromise = worker.fetch(new Request(origin + "/auth/login/options", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: heldBody, duplex: "half"
  }), { DB });
  await readingBody;
  sqlite.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(userId);
  releaseWorkerBody.enqueue(new TextEncoder().encode(loginBody));
  releaseWorkerBody.close();
  const workerResult = await workerResultPromise;
  assert.equal(workerResult.status, 401);
  assert.deepEqual(await workerResult.json(), nodeResult.body, "Node and Worker preserve the same inactive-account response");

  const credentiallessUser = { id: "login-no-passkey-user", email: "no-passkey@example.test", displayName: "Credentialless", status: "active" };
  writeFileSync(authFile, JSON.stringify({
    ...state,
    users: [{ ...state.users[0], status: "disabled" }, credentiallessUser]
  }));
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(credentiallessUser.id, credentiallessUser.email, credentiallessUser.displayName, new Date().toISOString());
  const workerChallengesBefore = sqlite.prepare("SELECT COUNT(*) AS total FROM challenges").get().total;
  for (const address of ["unknown@example.test", email, credentiallessUser.email]) {
    const nodeUnavailable = await nodePost(port, "/auth/login/options", { email: address }).then(responseResult);
    const workerUnavailable = await worker.fetch(new Request(origin + "/auth/login/options", {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: address })
    }), { DB }).then(responseResult);
    assert.deepEqual(nodeUnavailable, { status: 401, body: genericLoginError }, `Node hides account state for ${address}`);
    assert.deepEqual(workerUnavailable, nodeUnavailable, `Worker matches the generic response for ${address}`);
  }
  assert.equal(authenticationOptionsGenerated, 0, "unavailable accounts do not generate WebAuthn options");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM challenges").get().total, workerChallengesBefore,
    "unavailable accounts do not create login challenges");
});

test("Node and Worker reject login verification when the passkey is revoked during body parsing", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-login-revoke-race-"));
  const authFile = join(directory, "auth.json");
  let challengeSequence = 0;
  let verificationCalls = 0;
  const nodeState = {
    users: [{ id: userId, email, displayName: "Race fixture", status: "active" }],
    credentials: ["login-race-passkey-a", credentialId].map(id => ({
      id, userId, publicKey: Buffer.from("fixture-key").toString("base64url"), counter: 0, transports: []
    })),
    invites: [], emailTokens: []
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  const server = createServer({
    dataDir: directory,
    webauthn: {
      generateAuthenticationOptions: async () => ({ challenge: `revoke-race-${++challengeSequence}` }),
      verifyAuthenticationResponse: async () => {
        verificationCalls += 1;
        return { verified: true, authenticationInfo: { userVerified: true, newCounter: 1 } };
      }
    }
  });
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const login = async id => {
    const optionsResponse = await nodePost(port, "/auth/login/options", { email });
    assert.equal(optionsResponse.status, 200);
    const options = await optionsResponse.json();
    const response = await nodePost(port, "/auth/login/verify", {
      attemptId: options.attemptId, response: { id }
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  };
  const activeCookie = await login("login-race-passkey-a");
  const revokedCookie = await login(credentialId);
  verificationCalls = 0;
  const nodeOptionsResponse = await nodePost(port, "/auth/login/options", { email });
  const nodeOptions = await nodeOptionsResponse.json();
  const heldNode = holdNodePost(server, port, "/auth/login/verify", {
    attemptId: nodeOptions.attemptId, response: { id: credentialId }
  });
  await heldNode.entered;
  const nodeRevocation = await nodePost(port, "/auth/credentials/revoke", { id: credentialId }, activeCookie);
  assert.equal(nodeRevocation.status, 200);
  heldNode.release();
  const nodeRejected = await heldNode.response;
  assert.equal(nodeRejected.status, 401);
  assert.deepEqual(nodeRejected.body, { error: "This passkey is not registered." });
  assert.equal(nodeRejected.headers["set-cookie"], undefined);
  assert.equal(verificationCalls, 0, "a credential removed before body completion is not passed to WebAuthn verification");
  assert.equal((await nodePost(port, "/auth/logout", {}, revokedCookie)).status, 401,
    "revoking the credential also invalidates its existing Node session");

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(userId, email, "Race fixture", new Date().toISOString());
  for (const id of ["login-race-passkey-a", credentialId]) {
    sqlite.prepare(`INSERT INTO credentials
      (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
      VALUES (?, 'fixture', 0, '[]', 'Fixture', ?, 'singleDevice', 0, ?)`)
      .run(id, new Date().toISOString(), userId);
  }
  const workerSessionA = "login-race-session-a";
  const workerSessionB = "login-race-session-b";
  const hash = value => createHash("sha256").update(value).digest("hex");
  for (const [token, id] of [[workerSessionA, "login-race-passkey-a"], [workerSessionB, credentialId]]) {
    sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)")
      .run(hash(token), id, Date.now() + 60_000, userId);
  }
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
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
  const workerPost = (pathname, body, token = "") => worker.fetch(new Request(origin + pathname, {
    method: "POST",
    headers: {
      origin, "content-type": "application/json",
      ...(token ? { cookie: `__Host-admin_session=${token}` } : {})
    },
    body: JSON.stringify(body)
  }), { DB });
  const workerOptionsResponse = await workerPost("/auth/login/options", { email });
  assert.equal(workerOptionsResponse.status, 200);
  const workerOptions = await workerOptionsResponse.json();
  let releaseWorkerBody;
  let workerReadingBody;
  const readingBody = new Promise(resolve => { workerReadingBody = resolve; });
  const delayedBody = new ReadableStream({
    start(controller) { releaseWorkerBody = controller; },
    pull() { workerReadingBody(); }
  });
  const workerVerify = worker.fetch(new Request(origin + "/auth/login/verify", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: delayedBody, duplex: "half"
  }), { DB });
  await readingBody;
  const workerRevocation = await workerPost("/auth/credentials/revoke", { id: credentialId }, workerSessionA);
  assert.equal(workerRevocation.status, 200);
  releaseWorkerBody.enqueue(new TextEncoder().encode(JSON.stringify({
    attemptId: workerOptions.attemptId, response: { id: credentialId }
  })));
  releaseWorkerBody.close();
  const workerRejected = await workerVerify;
  assert.equal(workerRejected.status, nodeRejected.status);
  assert.deepEqual(await workerRejected.json(), nodeRejected.body);
  assert.equal(workerRejected.headers.get("set-cookie"), null);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE id = ?").get(credentialId).total, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total, 1,
    "revocation deletes only sessions associated with the removed passkey");
  assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ?").get("login-race-passkey-a").counter, 0,
    "a rejected login does not alter the surviving credential counter");
});

test("Node and Worker isolate account and discoverable challenge caps", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-challenge-cap-parity-"));
  const authFile = join(directory, "auth.json");
  const inviteA = "challenge-cap-account-a-invite";
  const inviteB = "challenge-cap-account-b-invite";
  const inviteC = "challenge-cap-account-c-invite";
  const hash = value => createHash("sha256").update(value).digest("hex");
  let nodeChallenge = 0;
  const nodeState = {
    users: ["a", "b", "c"].map(key => ({
      id: `challenge-cap-${key}`, email: `challenge-cap-${key}@example.test`, displayName: `Account ${key.toUpperCase()}`, status: "active"
    })),
    credentials: ["a", "b", "c"].map(key => ({
      id: `challenge-cap-${key}-passkey`, userId: `challenge-cap-${key}`, publicKey: "fixture", counter: 0, transports: []
    })),
    invites: [[inviteA, "a"], [inviteB, "b"], [inviteC, "c"]].map(([token, key]) => ({
      hash: hash(token), userId: `challenge-cap-${key}`, expiresAt: Date.now() + 10 * 60_000
    })),
    emailTokens: []
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  const server = createServer({
    dataDir: directory,
    webauthn: {
      generateAuthenticationOptions: async () => ({ challenge: `challenge-cap-${++nodeChallenge}` }),
      generateRegistrationOptions: async () => ({ challenge: `registration-cap-${++nodeChallenge}` })
    }
  });
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  for (const key of ["a", "b", "c"]) {
    sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
      .run(`challenge-cap-${key}`, `challenge-cap-${key}@example.test`, `Account ${key.toUpperCase()}`, new Date().toISOString());
    sqlite.prepare(`INSERT INTO credentials
      (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
      VALUES (?, 'fixture', 0, '[]', 'Fixture', ?, 'singleDevice', 0, ?)`)
      .run(`challenge-cap-${key}-passkey`, new Date().toISOString(), `challenge-cap-${key}`);
  }
  for (const [token, key] of [[inviteA, "a"], [inviteB, "b"], [inviteC, "c"]]) {
    sqlite.prepare("INSERT INTO invites (token_hash, expires_at, user_id) VALUES (?, ?, ?)")
      .run(hash(token), Date.now() + 10 * 60_000, `challenge-cap-${key}`);
  }
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => {
            const result = statement.run(...values);
            return { meta: { changes: result.changes } };
          }
        };
      } };
    }
  };
  const origin = "https://portfolio.example";
  const nodeOptions = (body, pathname = "/auth/login/options") => nodePost(port, pathname, body);
  const workerOptions = (body, pathname = "/auth/login/options") => worker.fetch(new Request(origin + pathname, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
  }), { DB });
  const paired = async (body, pathname = "/auth/login/options") => {
    const [nodeResponse, workerResponse] = await Promise.all([nodeOptions(body, pathname), workerOptions(body, pathname)]);
    assert.equal(workerResponse.status, nodeResponse.status, `${pathname} status matches across runtimes`);
    return { node: nodeResponse, worker: workerResponse };
  };
  const assertBoth = async (body, pathname, status) => {
    const result = await paired(body, pathname);
    assert.equal(result.node.status, status);
    assert.equal(result.worker.status, status);
    if (status === 429) {
      assert.deepEqual(await result.node.json(), { error: "Too many pending passkey attempts." });
      assert.deepEqual(await result.worker.json(), { error: "Too many pending passkey attempts." });
    }
  };
  const loginA = { email: "challenge-cap-a@example.test" };
  const loginB = { email: "challenge-cap-b@example.test" };
  const registerA = { inviteToken: inviteA };
  const registerB = { inviteToken: inviteB };
  const registerC = { inviteToken: inviteC };
  const discoverable = { discoverable: true };

  for (let index = 0; index < 100; index += 1) { await assertBoth(loginA, "/auth/login/options", 200); }
  await assertBoth(loginA, "/auth/login/options", 429);
  await assertBoth(loginB, "/auth/login/options", 200);
  await assertBoth(registerA, "/auth/register/options", 200);

  for (let index = 0; index < 99; index += 1) { await assertBoth(discoverable, "/auth/login/options", 200); }
  const concurrentDiscoverable = await Promise.all([
    paired(discoverable, "/auth/login/options"),
    paired(discoverable, "/auth/login/options")
  ]);
  assert.deepEqual(concurrentDiscoverable.map(result => result.node.status).sort(), [200, 429]);
  assert.deepEqual(concurrentDiscoverable.map(result => result.worker.status).sort(), [200, 429]);
  for (const result of concurrentDiscoverable) {
    assert.equal(result.worker.status, result.node.status, "global discoverable cap is atomic and consistent");
    if (result.node.status === 429) {
      assert.deepEqual(await result.node.json(), { error: "Too many pending passkey attempts." });
      assert.deepEqual(await result.worker.json(), { error: "Too many pending passkey attempts." });
    }
  }
  await assertBoth(registerA, "/auth/register/options", 200);
  for (let index = 0; index < 100; index += 1) { await assertBoth(registerC, "/auth/register/options", 200); }
  await assertBoth(registerC, "/auth/register/options", 429);
  await assertBoth({ email: "challenge-cap-c@example.test" }, "/auth/login/options", 200);
  await assertBoth(registerB, "/auth/register/options", 200);

  for (let index = 1; index < 99; index += 1) { await assertBoth(loginB, "/auth/login/options", 200); }
  const concurrent = await Promise.all([
    paired(loginB, "/auth/login/options"),
    paired(loginB, "/auth/login/options")
  ]);
  assert.deepEqual(concurrent.map(result => result.node.status).sort(), [200, 429]);
  assert.deepEqual(concurrent.map(result => result.worker.status).sort(), [200, 429]);
  for (const result of concurrent) {
    assert.equal(result.worker.status, result.node.status, "concurrent slot admission has the same response status");
    if (result.node.status === 429) {
      assert.deepEqual(await result.node.json(), { error: "Too many pending passkey attempts." });
      assert.deepEqual(await result.worker.json(), { error: "Too many pending passkey attempts." });
    }
  }
});

test("Node and Worker reject mismatched or missing handles in discoverable login", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-discoverable-handle-parity-"));
  const authFile = join(directory, "auth.json");
  const userId = "discoverable-owner";
  const otherUserId = "discoverable-other-account";
  const email = "discoverable-owner@example.test";
  const credentialId = "discoverable-passkey";
  let nodeChallenge = 0;
  let verifierCalls = 0;
  const nodeState = {
    users: [
      { id: userId, email, displayName: "Discoverable owner", status: "active" },
      { id: otherUserId, email: "discoverable-other@example.test", displayName: "Other account", status: "active" }
    ],
    credentials: [{ id: credentialId, userId, publicKey: Buffer.from("fixture-key").toString("base64url"), counter: 7, transports: [] }],
    invites: [], emailTokens: []
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  const server = createServer({
    dataDir: directory,
    webauthn: {
      generateAuthenticationOptions: async () => ({ challenge: `discoverable-${++nodeChallenge}` }),
      verifyAuthenticationResponse: async () => {
        verifierCalls += 1;
        return { verified: true, authenticationInfo: { userVerified: true, newCounter: 8 } };
      }
    }
  });
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  const insertUser = sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)");
  insertUser.run(userId, email, "Discoverable owner", new Date().toISOString());
  insertUser.run(otherUserId, "discoverable-other@example.test", "Other account", new Date().toISOString());
  sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, ?, 7, '[]', 'Fixture', ?, 'singleDevice', 0, ?)`)
    .run(credentialId, Buffer.from("fixture-key").toString("base64url"), new Date().toISOString(), userId);
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
          all: () => ({ results: statement.all(...values) }),
          run: () => {
            const result = statement.run(...values);
            return { meta: { changes: result.changes } };
          }
        };
      } };
    }
  };
  const origin = "https://portfolio.example";
  const nodePostRoute = (pathname, body) => nodePost(port, pathname, body);
  const workerPostRoute = (pathname, body) => worker.fetch(new Request(origin + pathname, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body)
  }), { DB });

  for (const handle of [Buffer.from(otherUserId).toString("base64url"), undefined]) {
    const [nodeOptionsResponse, workerOptionsResponse] = await Promise.all([
      nodePostRoute("/auth/login/options", { discoverable: true }),
      workerPostRoute("/auth/login/options", { discoverable: true })
    ]);
    assert.equal(nodeOptionsResponse.status, 200);
    assert.equal(workerOptionsResponse.status, 200);
    const nodeOptions = await nodeOptionsResponse.json();
    const workerOptions = await workerOptionsResponse.json();
    const nodeBody = { attemptId: nodeOptions.attemptId, response: { id: credentialId, response: {} } };
    const workerBody = { attemptId: workerOptions.attemptId, response: { id: credentialId, response: {} } };
    if (handle !== undefined) {
      nodeBody.response.response.userHandle = handle;
      workerBody.response.response.userHandle = handle;
    }

    const [nodeRejected, workerRejected] = await Promise.all([
      nodePostRoute("/auth/login/verify", nodeBody),
      workerPostRoute("/auth/login/verify", workerBody)
    ]);
    assert.equal(nodeRejected.status, 401);
    assert.equal(workerRejected.status, nodeRejected.status);
    const error = { error: "Use account-specific sign-in for this passkey." };
    assert.deepEqual(await nodeRejected.json(), error);
    assert.deepEqual(await workerRejected.json(), error);
    assert.equal(nodeRejected.headers.get("set-cookie"), null);
    assert.equal(workerRejected.headers.get("set-cookie"), null);
    assert.equal(verifierCalls, 0, "Node rejects the handle before WebAuthn verification");
    assert.equal(JSON.parse(readFileSync(authFile, "utf8")).credentials[0].counter, 7);
    assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(credentialId, userId).counter, 7);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get().total, 0);

    const [nodeReplay, workerReplay] = await Promise.all([
      nodePostRoute("/auth/login/verify", nodeBody),
      workerPostRoute("/auth/login/verify", workerBody)
    ]);
    assert.equal(nodeReplay.status, 400);
    assert.equal(workerReplay.status, nodeReplay.status);
    const expired = { error: "The sign-in attempt expired. Try again." };
    assert.deepEqual(await nodeReplay.json(), expired);
    assert.deepEqual(await workerReplay.json(), expired);
  }
});

test("Node and Worker preserve the sole passkey and session when revocation is rejected", async t => {
  const directory = mkdtempSync(join(tmpdir(), "auth-last-passkey-parity-"));
  const authFile = join(directory, "auth.json");
  const userId = "last-passkey-owner";
  const email = "last-passkey-owner@example.test";
  const credentialId = "last-passkey-only";
  let nodeChallenge = 0;
  const nodeState = {
    users: [{ id: userId, email, displayName: "Last passkey owner", status: "active" }],
    credentials: [{ id: credentialId, userId, publicKey: Buffer.from("fixture-key").toString("base64url"), counter: 7, transports: [] }],
    invites: [], emailTokens: []
  };
  writeFileSync(authFile, JSON.stringify(nodeState));
  const server = createServer({
    dataDir: directory,
    webauthn: {
      generateAuthenticationOptions: async () => ({ challenge: `last-passkey-${++nodeChallenge}` }),
      verifyAuthenticationResponse: async () => ({
        verified: true, authenticationInfo: { userVerified: true, newCounter: 8 }
      })
    }
  });
  const port = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.setAllowedHosts([`127.0.0.1:${value}`]);
      resolve(value);
    });
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user"]) {
    sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8"));
  }
  sqlite.prepare("INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)")
    .run(userId, email, "Last passkey owner", new Date().toISOString());
  sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, ?, 7, '[]', 'Only key', ?, 'singleDevice', 0, ?)`)
    .run(credentialId, Buffer.from("fixture-key").toString("base64url"), new Date().toISOString(), userId);
  const workerSessionToken = "last-passkey-session-token";
  const hash = value => createHash("sha256").update(value).digest("hex");
  sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)")
    .run(hash(workerSessionToken), credentialId, Date.now() + 60_000, userId);
  const DB = {
    prepare(query) {
      return { bind(...values) {
        const statement = sqlite.prepare(query);
        return {
          first: () => statement.get(...values) ?? null,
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
  const nodeLoginOptions = await nodePost(port, "/auth/login/options", { email });
  assert.equal(nodeLoginOptions.status, 200);
  const nodeOptions = await nodeLoginOptions.json();
  const nodeLogin = await nodePost(port, "/auth/login/verify", {
    attemptId: nodeOptions.attemptId, response: { id: credentialId }
  });
  assert.equal(nodeLogin.status, 200);
  const nodeCookie = nodeLogin.headers.get("set-cookie").split(";")[0];
  const nodeCounterBefore = JSON.parse(readFileSync(authFile, "utf8")).credentials[0].counter;

  const postWorker = (pathname, body) => worker.fetch(new Request(origin + pathname, {
    method: "POST",
    headers: { origin, "content-type": "application/json", cookie: `__Host-admin_session=${workerSessionToken}` },
    body: JSON.stringify(body)
  }), { DB });
  const [nodeRejected, workerRejected] = await Promise.all([
    nodePost(port, "/auth/credentials/revoke", { id: credentialId }, nodeCookie),
    postWorker("/auth/credentials/revoke", { id: credentialId })
  ]);
  assert.equal(nodeRejected.status, 409);
  assert.equal(workerRejected.status, nodeRejected.status);
  const error = { error: "The last passkey cannot be revoked. Add another first." };
  assert.deepEqual(await nodeRejected.json(), error);
  assert.deepEqual(await workerRejected.json(), error);
  assert.equal(nodeRejected.headers.get("set-cookie"), null);
  assert.equal(workerRejected.headers.get("set-cookie"), null);
  assert.equal(JSON.parse(readFileSync(authFile, "utf8")).credentials.length, 1);
  assert.equal(JSON.parse(readFileSync(authFile, "utf8")).credentials[0].counter, nodeCounterBefore,
    "rejected revocation preserves the Node credential counter");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM credentials WHERE id = ? AND user_id = ?").get(credentialId, userId).total, 1);
  assert.equal(sqlite.prepare("SELECT counter FROM credentials WHERE id = ? AND user_id = ?").get(credentialId, userId).counter, 7);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?").get(userId).total, 1,
    "rejected revocation preserves the Worker session");

  const [nodeCredentials, workerCredentials] = await Promise.all([
    fetch(`http://127.0.0.1:${port}/auth/credentials`, { headers: { cookie: nodeCookie } }),
    worker.fetch(new Request(origin + "/auth/credentials", { headers: { cookie: `__Host-admin_session=${workerSessionToken}` } }), { DB })
  ]);
  assert.equal(nodeCredentials.status, 200, "the Node session remains usable after the 409");
  assert.equal(workerCredentials.status, nodeCredentials.status, "the Worker session remains usable after the 409");
  assert.deepEqual((await nodeCredentials.json()).credentials.map(item => item.id), [credentialId]);
  assert.deepEqual((await workerCredentials.json()).credentials.map(item => item.id), [credentialId]);
});
