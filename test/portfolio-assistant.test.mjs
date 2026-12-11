/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/portfolio-assistant.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { portfolioEvidence, generateAnswer, MODEL } from "../scripts/portfolio-assistant.mjs";

test("inference uses dated portfolio arithmetic and excludes private record fields", async () => {
  const trades = [{date:"2026-02-01", side:"buy", ticker:"ABC", qty:2, price:10, total:21, ref:"private-reference"}];
  const portfolio = { account:{name:"private-owner", cash:10}, trades, unreconciled:[] };
  const dates = ["2026-02-01", "2026-02-02"];
  const prices = { snapshots: dates.map((date,i) => ({date, quotes:{ABC:{price:10+i, asOf:date}}})) };
  const evidence = portfolioEvidence(portfolio, prices, "What if ABC drops?");
  assert.equal(evidence.accountValue, 32);
  assert.equal(evidence.recordedTradeFees, 1);
  assert.equal(evidence.holdingsHistory.at(-1).changeSincePreviousSnapshot, 2);
  const binding = { async run(model, options) {
    assert.equal(model, MODEL);
    assert.doesNotMatch(JSON.stringify(options), /private-/);
    assert.equal(JSON.parse(options.messages[1].content).question, "What if ABC drops?");
    return {response:"Model-generated response"};
  } };
  assert.equal(await generateAnswer(binding, "What if ABC drops?", evidence), "Model-generated response");
});
test("quota exhaustion and empty model output remain visible errors", async () => {
  await assert.rejects(generateAnswer({run:async()=>{throw new Error("daily neuron limit");}}, "why", {}), {status:429});
  await assert.rejects(generateAnswer({run:async()=>({response:""})}, "why", {}), {status:502});
});

test("Worker POST /api/insights sends bounded portfolio evidence for an authenticated same-origin request", async () => {
  const { default: worker } = await import("../worker.mjs");
  const token = "portfolio-assistant-worker-test-session";
  const userId = "assistant-test-user";
  const sessionHash = createHash("sha256").update(token).digest("hex");
  const portfolio = {
    account: { name: "private-account-name", cash: 10 },
    trades: [{
      date: "2026-02-01", side: "buy", ticker: "ABC", qty: 2, price: 10, total: 21,
      ref: "private-trade-reference"
    }],
    unreconciled: [{ ticker: "XYZ", qty: 3, total: 30, ref: "private-receipt-reference" }]
  };
  const prices = {
    stocks: { ABC: { sector: "Sample sector" } },
    snapshots: [
      { date: "2026-02-01", source: "Sample quotes", quotes: { ABC: { price: 10, asOf: "2026-02-01" } } },
      { date: "2026-02-02", source: "Sample quotes", quotes: { ABC: { price: 11, asOf: "2026-02-02" } } }
    ]
  };
  const sql = {
    session: "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)",
    flag: "SELECT value FROM app_meta WHERE key = ?",
    keys: "SELECT key FROM user_dashboard_data WHERE user_id = ?",
    data: "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?",
    history: "SELECT value FROM app_meta WHERE key GLOB 'nse-day/*' ORDER BY key DESC LIMIT 90"
  };
  const allowedQueries = new Set(Object.values(sql));
  const DB = {
    prepare(query) {
      assert.ok(allowedQueries.has(query), `Unexpected D1 query: ${query}`);
      let values = [];
      const statement = {
        bind(...boundValues) { values = boundValues; return statement; },
        async first() {
          if (query === sql.session) {
            assert.deepEqual(values, [sessionHash]);
            return { user_id: userId, credential_id: "assistant-test-key", expires_at: Date.now() + 60_000 };
          }
          if (query === sql.flag) {
            assert.deepEqual(values, ["workers_ai_free_plan"]);
            return { value: "enabled" };
          }
          if (query === sql.data) {
            assert.equal(values[0], userId);
            assert.ok(values[1] === "portfolio" || values[1] === "prices");
            return { value: JSON.stringify(values[1] === "portfolio" ? portfolio : prices) };
          }
          assert.fail(`Unexpected D1 first(): ${query}`);
        },
        async all() {
          if (query === sql.keys) {
            assert.deepEqual(values, [userId]);
            return { results: [{ key: "portfolio" }, { key: "prices" }] };
          }
          assert.equal(query, sql.history);
          assert.deepEqual(values, []);
          return { results: [] };
        },
        async run() {
          assert.fail(`Unexpected D1 write: ${query}`);
        }
      };
      return statement;
    }
  };

  let invocation;
  const AI = {
    async run(model, options) {
      invocation = { model, options };
      return { response: "Portfolio evidence answer." };
    }
  };
  const request = new Request("https://portfolio.example/api/insights", {
    method: "POST",
    headers: {
      cookie: "__Host-admin_session=" + token,
      origin: "https://portfolio.example",
      "content-type": "application/json"
    },
    body: JSON.stringify({ question: "What is my ABC position worth?" })
  });

  const response = await worker.fetch(request, { DB, AI });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.equal(body.text, "Portfolio evidence answer.");
  assert.equal(body.asOf, "2026-02-02");
  assert.equal(body.model, "gpt-oss-20b");
  assert.equal(invocation.model, MODEL);

  const userMessage = JSON.parse(invocation.options.messages[1].content);
  assert.equal(userMessage.question, "What is my ABC position worth?");
  assert.equal(userMessage.portfolio.accountValue, 32);
  assert.equal(userMessage.portfolio.holdingsValue, 22);
  assert.equal(userMessage.portfolio.recordedTradeFees, 1);
  assert.equal(userMessage.portfolio.quoteDate, "2026-02-02");
  assert.deepEqual(userMessage.portfolio.holdings.map(({ ticker, shares, price }) => ({ ticker, shares, price })), [
    { ticker: "ABC", shares: 2, price: 11 }
  ]);
  const aiInput = JSON.stringify(invocation.options);
  assert.doesNotMatch(aiInput, /private-account-name|private-trade-reference|private-receipt-reference/);
  assert.equal(Object.hasOwn(userMessage.portfolio, "accountName"), false);
  assert.equal(Object.hasOwn(userMessage.portfolio.holdings[0], "ref"), false);
  assert.deepEqual(userMessage.portfolio.unresolvedReceipts, [{ ticker: "XYZ", shares: 3, amount: 30 }]);
});

test("Worker portfolio inference includes only the authenticated tenant's derived evidence", async t => {
  const { default: worker } = await import("../worker.mjs");
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  for (const migration of ["0001_initial", "0002_multi_user", "0003_order_monitor", "0004_investor_documents", "0005_research_alerts", "0006_private_documents"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }

  const identities = [
    {
      id: "assistant-tenant-one", token: "assistant-tenant-one-session", credential: "assistant-tenant-one-key",
      question: "What is my SCOM position worth?",
      portfolio: {
        account: { name: "private-account-one", cash: 100 },
        trades: [{ date: "2026-02-01", side: "buy", ticker: "SCOM", qty: 2, price: 10, total: 21, ref: "private-trade-one" }],
        unreconciled: [{ ticker: "BAT", qty: 1, total: 30, ref: "private-receipt-one" }]
      },
      prices: { stocks: { SCOM: { sector: "Tenant one sector" } }, snapshots: [
        { date: "2026-02-02", source: "Tenant one quotes", quotes: { SCOM: { price: 12, asOf: "2026-02-02" } } }
      ] }
    },
    {
      id: "assistant-tenant-two", token: "assistant-tenant-two-session", credential: "assistant-tenant-two-key",
      question: "What is my EQTY position worth?",
      portfolio: {
        account: { name: "private-account-two", cash: 200 },
        trades: [{ date: "2026-02-01", side: "buy", ticker: "EQTY", qty: 3, price: 20, total: 62, ref: "private-trade-two" }],
        unreconciled: [{ ticker: "KCB", qty: 2, total: 70, ref: "private-receipt-two" }]
      },
      prices: { stocks: { EQTY: { sector: "Tenant two sector" } }, snapshots: [
        { date: "2026-02-02", source: "Tenant two quotes", quotes: { EQTY: { price: 25, asOf: "2026-02-02" } } }
      ] }
    }
  ];
  const insertUser = sqlite.prepare(`INSERT INTO users
    (id, email, display_name, status, created_at, is_legacy) VALUES (?, ?, ?, 'active', ?, 0)`);
  const insertCredential = sqlite.prepare(`INSERT INTO credentials
    (id, public_key, counter, transports, label, created_at, device_type, backed_up, user_id)
    VALUES (?, 'fixture', 0, '[]', 'Tenant fixture', '2026-12-11', 'singleDevice', 0, ?)`);
  const insertSession = sqlite.prepare("INSERT INTO sessions (token_hash, credential_id, expires_at, user_id) VALUES (?, ?, ?, ?)");
  const insertData = sqlite.prepare("INSERT INTO user_dashboard_data (user_id, key, value) VALUES (?, ?, ?)");
  for (const [index, identity] of identities.entries()) {
    insertUser.run(identity.id, identity.id + "@example.test", "Assistant tenant " + (index + 1), "2026-12-11T00:00:00.000Z");
    insertCredential.run(identity.credential, identity.id);
    insertSession.run(createHash("sha256").update(identity.token).digest("hex"), identity.credential, Date.now() + 60_000, identity.id);
    insertData.run(identity.id, "portfolio", JSON.stringify(identity.portfolio));
    insertData.run(identity.id, "prices", JSON.stringify(identity.prices));
  }
  sqlite.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run("workers_ai_free_plan", "enabled");

  const queries = [];
  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      let values = [];
      return {
        bind(...boundValues) { values = boundValues; return this; },
        first() { queries.push({ sql, values: [...values] }); return statement.get(...values) ?? null; },
        all() { queries.push({ sql, values: [...values] }); return { results: statement.all(...values) }; },
        run() { queries.push({ sql, values: [...values] }); return { meta: { changes: Number(statement.run(...values).changes) } }; }
      };
    }
  };
  const invocations = [];
  const AI = { async run(model, options) {
    invocations.push({ model, options, userMessage: JSON.parse(options.messages[1].content) });
    return { response: "Synthetic account evidence response." };
  } };
  const env = { DB, AI };

  for (const identity of identities) {
    const dataQueryStart = queries.length;
    const response = await worker.fetch(new Request("https://portfolio.example/api/insights", {
      method: "POST",
      headers: {
        cookie: "__Host-admin_session=" + identity.token,
        origin: "https://portfolio.example",
        "content-type": "application/json"
      },
      body: JSON.stringify({ question: identity.question })
    }), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      text: "Synthetic account evidence response.",
      asOf: "2026-02-02",
      model: "gpt-oss-20b"
    });

    const dataQueries = queries.slice(dataQueryStart).filter(({ sql }) => sql ===
      "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?");
    assert.deepEqual(dataQueries.map(({ values }) => values[0]), [identity.id, identity.id],
      "portfolio and prices reads must both use the authenticated session user ID");
    assert.deepEqual(dataQueries.map(({ values }) => values[1]).sort(), ["portfolio", "prices"]);
    assert.deepEqual(queries.slice(dataQueryStart).filter(({ sql }) => /^(INSERT|UPDATE|DELETE)\b/i.test(sql)), [],
      "inference reads must not mutate tenant records");
  }

  assert.equal(invocations.length, 2);
  for (const [index, identity] of identities.entries()) {
    const invocation = invocations[index];
    assert.equal(invocation.model, MODEL);
    assert.equal(invocation.userMessage.question, identity.question);
    const evidence = invocation.userMessage.portfolio;
    const ownTicker = index === 0 ? "SCOM" : "EQTY";
    const otherTicker = index === 0 ? "EQTY" : "SCOM";
    const ownReceiptTicker = index === 0 ? "BAT" : "KCB";
    const otherReceiptTicker = index === 0 ? "KCB" : "BAT";
    const ownSector = index === 0 ? "Tenant one sector" : "Tenant two sector";
    const otherSector = index === 0 ? "Tenant two sector" : "Tenant one sector";
    const otherSource = index === 0 ? "Tenant two quotes" : "Tenant one quotes";
    assert.deepEqual(evidence.holdings.map(row => row.ticker), [ownTicker]);
    assert.deepEqual(evidence.unresolvedReceipts.map(row => row.ticker), [ownReceiptTicker]);
    assert.equal(evidence.holdings[0].sector, ownSector);
    assert.equal(evidence.currentCash, index === 0 ? 100 : 200);
    assert.equal(evidence.quoteDate, "2026-02-02");
    assert.equal(evidence.source, index === 0 ? "Tenant one quotes" : "Tenant two quotes");
    assert.doesNotMatch(JSON.stringify(invocation.options), new RegExp(
      [otherTicker, otherReceiptTicker, otherSector, otherSource].join("|")));
    assert.doesNotMatch(JSON.stringify(invocation.options), /private-account-|private-trade-|private-receipt-/);
  }
});

test("Worker POST /api/insights rejects cross-origin requests before feature or account data reads", async () => {
  const { default: worker } = await import("../worker.mjs");
  const token = "portfolio-assistant-cross-origin-session";
  const sessionHash = createHash("sha256").update(token).digest("hex");
  const sessionQuery = "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)";
  const keysQuery = "SELECT key FROM user_dashboard_data WHERE user_id = ?";
  const DB = {
    prepare(query) {
      assert.ok(query === sessionQuery || query === keysQuery, `Unexpected D1 query before origin rejection: ${query}`);
      let values = [];
      const statement = {
        bind(...boundValues) { values = boundValues; return statement; },
        async first() {
          assert.equal(query, sessionQuery, `Unexpected D1 first() before origin rejection: ${query}`);
          assert.deepEqual(values, [sessionHash]);
          return {
            user_id: "cross-origin-test-user",
            credential_id: "cross-origin-test-key",
            expires_at: Date.now() + 60_000
          };
        },
        async all() {
          assert.equal(query, keysQuery, `Unexpected D1 all() before origin rejection: ${query}`);
          assert.deepEqual(values, ["cross-origin-test-user"]);
          return { results: [{ key: "portfolio" }, { key: "prices" }] };
        },
        async run() {
          assert.fail(`Unexpected D1 write before origin rejection: ${query}`);
        }
      };
      return statement;
    }
  };
  let aiInvoked = false;
  const AI = {
    async run() {
      aiInvoked = true;
      return { response: "Must not run." };
    }
  };
  const response = await worker.fetch(new Request("https://portfolio.example/api/insights", {
    method: "POST",
    headers: {
      cookie: "__Host-admin_session=" + token,
      origin: "https://attacker.example",
      "content-type": "application/json"
    },
    body: JSON.stringify({ question: "What is my account value?" })
  }), { DB, AI });

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Request origin not allowed." });
  assert.equal(aiInvoked, false);
});

test("Worker POST /api/insights returns unavailable before parsing when AI is disabled", async () => {
  const { default: worker } = await import("../worker.mjs");
  const token = "portfolio-assistant-disabled-ai-session";
  const userId = "disabled-ai-test-user";
  const sessionHash = createHash("sha256").update(token).digest("hex");
  const sql = {
    session: "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)",
    keys: "SELECT key FROM user_dashboard_data WHERE user_id = ?",
    flag: "SELECT value FROM app_meta WHERE key = ?"
  };
  const allowedQueries = new Set(Object.values(sql));
  const DB = {
    prepare(query) {
      assert.ok(allowedQueries.has(query), `Unexpected D1 query before disabled-AI response: ${query}`);
      let values = [];
      const statement = {
        bind(...boundValues) { values = boundValues; return statement; },
        async first() {
          if (query === sql.session) {
            assert.deepEqual(values, [sessionHash]);
            return {
              user_id: userId,
              credential_id: "disabled-ai-test-key",
              expires_at: Date.now() + 60_000
            };
          }
          if (query === sql.flag) {
            assert.deepEqual(values, ["workers_ai_free_plan"]);
            return { value: "disabled" };
          }
          assert.fail(`Unexpected D1 first(): ${query}`);
        },
        async all() {
          assert.equal(query, sql.keys);
          assert.deepEqual(values, [userId]);
          return { results: [{ key: "portfolio" }, { key: "prices" }] };
        },
        async run() {
          assert.fail(`Unexpected D1 write: ${query}`);
        }
      };
      return statement;
    }
  };
  let aiInvoked = false;
  const AI = {
    async run() {
      aiInvoked = true;
      return { response: "Must not run." };
    }
  };
  const response = await worker.fetch(new Request("https://portfolio.example/api/insights", {
    method: "POST",
    headers: {
      cookie: "__Host-admin_session=" + token,
      origin: "https://portfolio.example",
      "content-type": "application/json"
    },
    body: "{"
  }), { DB, AI });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Workers AI is unavailable." });
  assert.equal(aiInvoked, false);
});

test("Worker POST /api/insights hides unexpected AI provider errors behind a generic 503", async () => {
  const { default: worker } = await import("../worker.mjs");
  const token = "portfolio-assistant-provider-error-session";
  const userId = "provider-error-test-user";
  const sessionHash = createHash("sha256").update(token).digest("hex");
  const portfolio = {
    account: { cash: 10 },
    trades: [{ date: "2026-02-01", side: "buy", ticker: "ABC", qty: 2, price: 10, total: 21 }],
    unreconciled: []
  };
  const prices = {
    snapshots: [{ date: "2026-02-02", quotes: { ABC: { price: 11 } } }]
  };
  const sql = {
    session: "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)",
    keys: "SELECT key FROM user_dashboard_data WHERE user_id = ?",
    flag: "SELECT value FROM app_meta WHERE key = ?",
    data: "SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?",
    history: "SELECT value FROM app_meta WHERE key GLOB 'nse-day/*' ORDER BY key DESC LIMIT 90"
  };
  const allowedQueries = new Set(Object.values(sql));
  const DB = {
    prepare(query) {
      assert.ok(allowedQueries.has(query), `Unexpected D1 query: ${query}`);
      let values = [];
      const statement = {
        bind(...boundValues) { values = boundValues; return statement; },
        async first() {
          if (query === sql.session) {
            assert.deepEqual(values, [sessionHash]);
            return { user_id: userId, credential_id: "provider-error-test-key", expires_at: Date.now() + 60_000 };
          }
          if (query === sql.flag) {
            assert.deepEqual(values, ["workers_ai_free_plan"]);
            return { value: "enabled" };
          }
          if (query === sql.data) {
            assert.equal(values[0], userId);
            assert.ok(values[1] === "portfolio" || values[1] === "prices");
            return { value: JSON.stringify(values[1] === "portfolio" ? portfolio : prices) };
          }
          assert.fail(`Unexpected D1 first(): ${query}`);
        },
        async all() {
          if (query === sql.keys) {
            assert.deepEqual(values, [userId]);
            return { results: [{ key: "portfolio" }, { key: "prices" }] };
          }
          assert.equal(query, sql.history);
          assert.deepEqual(values, []);
          return { results: [] };
        },
        async run() {
          assert.fail(`Unexpected D1 write: ${query}`);
        }
      };
      return statement;
    }
  };
  let aiCalls = 0;
  const providerDetail = "UNIQUE_PROVIDER_DETAIL_SENTINEL_7F3A";
  const AI = {
    async run(model) {
      aiCalls++;
      assert.equal(model, MODEL);
      throw new Error(providerDetail);
    }
  };
  const response = await worker.fetch(new Request("https://portfolio.example/api/insights", {
    method: "POST",
    headers: {
      cookie: "__Host-admin_session=" + token,
      origin: "https://portfolio.example",
      "content-type": "application/json"
    },
    body: JSON.stringify({ question: "What is my ABC position worth?" })
  }), { DB, AI });

  const responseText = await response.text();
  assert.equal(response.status, 503);
  assert.deepEqual(JSON.parse(responseText), { error: "The AI service is temporarily unavailable. Try again." });
  assert.equal(aiCalls, 1);
  assert.ok(!responseText.includes(providerDetail));
});

test("Worker POST /api/insights rejects invalid questions and oversized JSON before account reads", async () => {
  const { default: worker } = await import("../worker.mjs");
  const sessionQuery = "SELECT user_id, credential_id, expires_at FROM sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status='active' AND c.id=sessions.credential_id AND c.user_id=sessions.user_id)";
  const keysQuery = "SELECT key FROM user_dashboard_data WHERE user_id = ?";
  const flagQuery = "SELECT value FROM app_meta WHERE key = ?";
  const cases = [
    {
      name: "invalid question",
      body: JSON.stringify({ question: "  " }),
      expected: { status: 400, error: "Enter a question of up to 1,200 characters." }
    },
    {
      name: "oversized JSON body",
      body: JSON.stringify({ question: "x".repeat(8192) }),
      expected: { status: 413, error: "Request is too large." }
    }
  ];

  for (const [index, scenario] of cases.entries()) {
    const token = "portfolio-assistant-invalid-input-" + index;
    const userId = "invalid-input-user-" + index;
    const sessionHash = createHash("sha256").update(token).digest("hex");
    const DB = {
      prepare(query) {
        assert.ok(
          query === sessionQuery || query === keysQuery || query === flagQuery,
          `${scenario.name}: unexpected D1 query: ${query}`
        );
        let values = [];
        const statement = {
          bind(...boundValues) { values = boundValues; return statement; },
          async first() {
            if (query === sessionQuery) {
              assert.deepEqual(values, [sessionHash]);
              return { user_id: userId, credential_id: "test-key", expires_at: Date.now() + 60_000 };
            }
            assert.equal(query, flagQuery);
            assert.deepEqual(values, ["workers_ai_free_plan"]);
            return { value: "enabled" };
          },
          async all() {
            assert.equal(query, keysQuery);
            assert.deepEqual(values, [userId]);
            return { results: [{ key: "portfolio" }, { key: "prices" }] };
          },
          async run() {
            assert.fail(`${scenario.name}: unexpected D1 write: ${query}`);
          }
        };
        return statement;
      }
    };
    let aiInvoked = false;
    const AI = {
      async run() {
        aiInvoked = true;
        assert.fail(`${scenario.name}: AI must not run`);
      }
    };
    const response = await worker.fetch(new Request("https://portfolio.example/api/insights", {
      method: "POST",
      headers: {
        cookie: "__Host-admin_session=" + token,
        origin: "https://portfolio.example",
        "content-type": "application/json"
      },
      body: scenario.body
    }), { DB, AI });

    assert.equal(response.status, scenario.expected.status, scenario.name);
    assert.deepEqual(await response.json(), { error: scenario.expected.error }, scenario.name);
    assert.equal(aiInvoked, false, scenario.name);
  }
});
