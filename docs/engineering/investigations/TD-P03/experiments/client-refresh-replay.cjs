/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : docs/engineering/investigations/TD-P03/experiments/client-refresh-replay.cjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

// Isolated model. These clock values are fixture settings.
const interval = 100;
const maxAge = 150;
const maxBackoff = 400;

function controller(read, now) {
  let context, view, pending, due = 0, failures = 0, suspended = false;
  return {
    select(account, ticker) {
      context = { account, ticker };
      pending = undefined;
      view = undefined;
      due = 0;
      failures = 0;
    },
    suspend(value) { suspended = value; },
    status() {
      if (!view) return "unavailable";
      return failures || now() - view.observedAt > maxAge ? "stale" : "current";
    },
    view: () => view,
    refresh() {
      if (suspended || !context || now() < due) return;
      if (pending) return pending;
      const requested = context;
      pending = Promise.resolve().then(() => read(requested)).then(result => {
        if (context !== requested) return;
        if (result.account !== requested.account || result.ticker !== requested.ticker ||
            !Number.isSafeInteger(result.version) || result.version < 1 ||
            !Number.isFinite(result.observedAt) || result.observedAt > now() ||
            !Number.isFinite(result.price) || result.price <= 0 ||
            (view && (result.version < view.version || result.observedAt < view.observedAt ||
              (result.version === view.version &&
               (result.observedAt !== view.observedAt || result.price !== view.price))))) {
          throw new Error("Unacceptable update");
        }
        view = result;
        failures = 0;
        due = now() + interval;
      }).catch(() => {
        if (context !== requested) return;
        failures++;
        due = now() + Math.min(maxBackoff, interval * 2 ** (failures - 1));
      }).finally(() => {
        if (context === requested) pending = undefined;
      });
      return pending;
    }
  };
}

function fixture() {
  let time = 0;
  const requests = [];
  const client = controller(context => new Promise((resolve, reject) => {
    requests.push({
      resolve: (version, observedAt = time, overrides = {}) =>
        resolve({ ...context, version, observedAt, price: 42, ...overrides }),
      reject: () => reject(new Error("offline"))
    });
  }), () => time);
  client.select("A", "PORT");
  return { client, requests, advance: ms => { time += ms; } };
}

async function start(client) {
  const request = client.refresh();
  assert(request);
  await Promise.resolve();
  return { request };
}

test("duplicate foreground and timer triggers coalesce", async () => {
  const { client, requests } = fixture();
  const first = client.refresh();
  assert.equal(first, client.refresh());
  await Promise.resolve();
  assert.equal(requests.length, 1);
  requests[0].resolve(1);
  await first;
  assert.equal(client.status(), "current");
});

test("foreground catches up once after time spent suspended", async () => {
  const { client, requests, advance } = fixture();
  const { request } = await start(client);
  requests[0].resolve(1);
  await request;
  client.suspend(true);
  advance(500);
  assert.equal(client.refresh(), undefined);
  assert.equal(client.status(), "stale");
  client.suspend(false);
  const resumed = client.refresh();
  assert.equal(client.refresh(), resumed);
  await Promise.resolve();
  assert.equal(requests.length, 2);
  requests[1].resolve(2);
  await resumed;
  assert.equal(client.status(), "current");
});

test("outage retains the accepted view and backs off before recovering", async () => {
  const { client, requests, advance } = fixture();
  let { request } = await start(client);
  requests[0].resolve(1);
  await request;
  const accepted = client.view();
  for (const [i, wait] of [100, 100, 200, 400].entries()) {
    advance(wait);
    ({ request } = await start(client));
    requests[i + 1].reject();
    await request;
    assert.equal(client.view(), accepted);
    assert.equal(client.status(), "stale");
    assert.equal(client.refresh(), undefined);
  }
  advance(400);
  ({ request } = await start(client));
  requests[5].resolve(2);
  await request;
  assert.equal(client.view().version, 2);
  assert.equal(client.status(), "current");
});

test("older, conflicting and malformed responses cannot replace accepted data", async () => {
  const { client, requests, advance } = fixture();
  let { request } = await start(client);
  requests[0].resolve(2);
  await request;
  for (const [i, response] of [[1, {}], [2, { price: 43 }], [3, { price: NaN }]].entries()) {
    advance([100, 100, 200][i]);
    ({ request } = await start(client));
    requests[i + 1].resolve(response[0], 0, response[1]);
    await request;
    assert.equal(client.view().version, 2);
    assert.equal(client.view().price, 42);
  }
});

test("obsolete account and ticker responses cannot publish or disrupt the current request", async () => {
  const { client, requests } = fixture();
  const { request: a } = await start(client);
  client.select("B", "PORT");
  const { request: b } = await start(client);
  client.select("B", "KPLC");
  const { request: selected } = await start(client);
  requests[1].reject();
  await b;
  assert.equal(client.refresh(), selected);
  requests[2].resolve(1);
  await selected;
  requests[0].resolve(9);
  await a;
  assert.equal(client.view().account, "B");
  assert.equal(client.view().ticker, "KPLC");
  assert.equal(client.view().version, 1);
});

test("first failure has no fallback data to display", async () => {
  const { client, requests } = fixture();
  const { request } = await start(client);
  requests[0].reject();
  await request;
  assert.equal(client.status(), "unavailable");
  assert.equal(client.view(), undefined);
});

test("returning to the same selection still invalidates its previous request", async () => {
  const { client, requests } = fixture();
  const { request: obsolete } = await start(client);
  client.select("B", "KPLC");
  client.select("A", "PORT");
  const { request: current } = await start(client);
  requests[1].resolve(2);
  await current;
  requests[0].resolve(9);
  await obsolete;
  assert.equal(client.view().version, 2);
});
