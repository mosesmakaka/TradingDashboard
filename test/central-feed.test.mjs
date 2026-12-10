/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/central-feed.test.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import assert from "node:assert/strict";
import test from "node:test";
import { buildFeed, collectMarketSources, marketSources } from "../central-intelligence/feed.mjs";
import { answerQuestion } from "../central-intelligence/questions.mjs";
import { parseFeed, publishers } from "../central-intelligence/sources.mjs";

test("feed picks issuer evidence and original media for the requested trading context", () => {
  const edition = {
    checkedAt: "2026-11-26T10:00:00Z",
    market: { status: "provider-unconfigured" },
    companies: [],
    marketNotes: [{ id: "nse", name: "NSE", scope: "Announcements", status: "indexed", documents: [
      { url: "https://www.nse.co.ke/kcb-result", title: "KCB Group financial results",
        firstIndexedAt: "2026-11-26T09:00:00Z" }
    ] }],
    news: {
      articles: [{ title: "Safaricom quarterly earnings", tickers: ["SCOM"], publisher: "Desk",
        url: "https://news.example/scom" }, { title: "KCB Group earnings", tickers: ["KCB"], publisher: "Desk",
        url: "https://news.example/kcb", imageURL: "https://news.example/kcb.jpg", videoURL: "https://news.example/kcb.mp4" }],
      feeds: [{ publisher: "Desk", status: "indexed" }]
    }
  };
  const result = buildFeed(edition, "https://central.example", new URLSearchParams("intent=company&tickers=KCB"));
  assert.deepEqual(result.cards.map(card => card.kind), ["disclosure", "news"]);
  assert.equal(result.cards[0].logoURL, "https://central.example/v1/logos/KCB.png");
  assert.equal(result.cards[1].videoURL, "https://news.example/kcb.mp4");
  assert.equal(result.quoteStatus, "provider-unconfigured");
  assert.equal(buildFeed(edition, "https://central.example", new URLSearchParams("intent=following")), null);
  assert.equal(buildFeed(edition, "https://central.example", new URLSearchParams("tickers=UNKNOWN")), null);
});

test("typed publisher video is separated from thumbnail and third-party enclosure is excluded", () => {
  const publisher = publishers[0];
  const item = url => `<item><title>KCB releases earnings</title>
    <link>https://www.businessdailyafrica.com/kcb</link>
    <media:content type="video/mp4" url="${url}" />
    <media:thumbnail url="https://www.businessdailyafrica.com/kcb.jpg" /></item>`;
  const [first] = parseFeed(item("https://www.businessdailyafrica.com/kcb.mp4"), publisher);
  assert.match(first.videoURL, /\.mp4$/);
  assert.match(first.imageURL, /\.jpg$/);
  assert.equal(parseFeed(item("https://foreign.example/unknown.mp4"), publisher)[0].videoURL, null);
});

test("official market collection keeps the last successful index during failure", async () => {
  const previous = [{ ...marketSources[0], documents: [{ title: "Listing notice" }], lastSuccessAt: "earlier" }];
  const result = await collectMarketSources(async () => { throw Error("unavailable"); }, previous, fetch, "now");
  assert.equal(result[0].status, "retained");
  assert.equal(result[0].lastSuccessAt, "earlier");
  assert.equal(result[1].status, "unavailable");
});

test("one analyst panel per UTC day uses three roles and discards uncited model output", async () => {
  const { dailyBrief } = await import("../central-intelligence/worker.mjs");
  const seen = [];
  let stored;
  const DB = {
    prepare(query) {
      return { bind: (...args) => ({
        first() {
          if (query.includes("INSERT") && stored === undefined) {
            stored = "null";
            return { key: args[0] };
          }
          return query.includes("SELECT") ? { value: stored } : null;
        },
        run() { stored = args[0]; }
      }) };
    }
  };
  const env = { DB, CENTRAL_AI_ENABLED: "1", AI: { async run(id, input) {
    seen.push({ id, role: input.messages[0].content });
    const sourceIds = id.includes("llama") ? [77] : [1];
    return { response: JSON.stringify({ points: [{ text: "Evidence needs issuer confirmation.", sourceIds }] }) };
  } } };
  const evidence = [{ id: 1, headline: "KCB results", url: "https://example.org/filing" }];
  const timestamp = "2026-11-26T10:00:00Z";
  const brief = await dailyBrief(env, evidence, timestamp);
  assert.equal(new Set(seen.map(item => item.id)).size, 3);
  assert.equal(new Set(seen.map(item => item.role)).size, 4);
  assert.equal(brief.models.length, 2);
  assert.equal(brief.points[0].citations[0].url, evidence[0].url);
  assert.equal(typeof brief.thesis, "string");
  assert.deepEqual(await dailyBrief(env, evidence, timestamp), brief);
  assert.equal(seen.length, 4);
});

test("scheduled research brief retains only deterministic evidence when every specialist fails",async()=>{
  const {dailyBrief}=await import("../central-intelligence/worker.mjs");
  const evidence=[{id:1,headline:"KCB Group publishes earnings",publisher:"Desk",url:"https://example.org/kcb-results",evidence:"publisher headline"}];
  const checkedAt="2026-11-26T10:00:00Z";
  const edition={checkedAt,analysis:{narrative:"Deterministic market narrative."},market:{status:"provider-unconfigured"},desk:{followUps:[]}};
  let modelCalls=0;
  const env={CENTRAL_AI_ENABLED:"1",AI:{async run(){modelCalls++;throw new Error("synthetic specialist failure with private details");}},DB:{prepare(query){return {bind:()=>({
    first:async()=>query.includes("INSERT")?{key:"daily-panel"}:{value:null},run:async()=>({meta:{changes:1}})
  })};}}};
  const brief=await dailyBrief(env,evidence,checkedAt,edition);
  assert.equal(modelCalls,3,"all three specialist calls must be attempted");
  assert.equal(brief.status,"evidence-only");
  assert.equal(brief.generatedAt,checkedAt);
  assert.equal(brief.thesis,edition.analysis.narrative);
  assert.equal(brief.counterpoint,"Comparable public quote feed is unconfigured; price confirmation is unavailable.");
  assert.deepEqual(brief.points,[{text:evidence[0].headline,citations:[evidence[0]]}]);
  assert.doesNotMatch(JSON.stringify(brief),/private details|synthetic specialist failure|ai-assisted|GPT-OSS|Llama|Gemma/);
  const unavailable=await dailyBrief(env,[],checkedAt,edition);
  assert.equal(unavailable.status,"unavailable");
  assert.deepEqual(unavailable.points,[]);
  assert.equal(modelCalls,3,"no-evidence fallback must not invoke specialists");
});

test("remote assistant streams only a bounded question and returns cited server evidence", async () => {
  const { default: worker } = await import("../central-intelligence/worker.mjs");
  const edition = {
    checkedAt: "2026-11-26T10:00:00Z", market: { status: "provider-unconfigured" },
    companies: [], news: { feeds: [], articles: [
      { title: "KCB Group publishes earnings", tickers: ["KCB"], publisher: "Desk", url: "https://example.org/earnings" }
    ] }
  };
  let modelCalls = 0;
  const env = { CENTRAL_AI_ENABLED: "1", AI: { async run() {
    modelCalls += 1;
    return { response: '{"points":[{"text":"Compare the published results.","sourceIds":[1]}]}' };
  } }, DB: { prepare(query) { return { bind: () => ({
    first: async () => query.includes("INSERT") ? { key: "budget" } : { value: JSON.stringify(edition) }
  }) }; } } };
  const send = body => worker.fetch(new Request("https://central.example/v1/answer", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  }), env);
  const response = await send({ question: "What do KCB earnings show?", ticker: "KCB" });
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await response.json();
  assert.equal(result.status, "ai-assisted");
  assert.equal(result.citations[0].url, "https://example.org/earnings");
  const personal = await send({ question: "What is my portfolio return?", ticker: "KCB" });
  assert.deepEqual((await personal.json()).citations, []);
  assert.equal(modelCalls, 1);
  assert.equal((await send({ question: "x".repeat(10_000) })).status, 413);
  assert.equal((await send({ question: "KCB earnings", ticker: "INVALID" })).status, 400);
});

test("answer route loads bounded archived evidence only for temporal questions", async () => {
  const { default: worker } = await import("../central-intelligence/worker.mjs");
  const edition = {
    checkedAt: "2026-12-10T10:00:00Z", market: { status: "provider-unconfigured" }, companies: [],
    news: { feeds: [], articles: [] }
  };
  const archive = [{ asOf: "2026-12-03T13:00:00Z", catalysts: [{
    ticker: "KCB", headline: "KCB Group quarterly results", sourceURL: "https://example.org/archive/kcb-results"
  }] }];
  const queries = [];
  const env = { DB: { prepare(query) {
    queries.push(query);
    const all = async () => {
      assert.match(query, /SELECT summary FROM research_days ORDER BY day DESC LIMIT 14/);
      return { results: archive.map(item => ({ summary: JSON.stringify(item) })) };
    };
    return { all, bind: (...values) => ({
      first: async () => {
        assert.deepEqual(values, ["central-edition-v1"]);
        return { value: JSON.stringify(edition) };
      },
      all
    }) };
  } } };
  const send = question => worker.fetch(new Request("https://central.example/v1/answer", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, ticker: "KCB" })
  }), env);

  const temporalResponse = await send("What is on the KCB timeline from last week?");
  assert.equal(temporalResponse.status, 200);
  const temporal = await temporalResponse.json();
  assert.equal(temporal.status, "sourced");
  assert.equal(temporal.citations[0].url, "https://example.org/archive/kcb-results");
  assert.equal(temporal.citations[0].title, "KCB Group quarterly results");
  assert.equal(temporal.citations[0].observedAt, "2026-12-03T13:00:00Z");
  assert.equal(temporal.citations[0].dateBasis, "archived edition");
  assert.equal(temporal.citations[0].evidenceType, "archive");
  assert.deepEqual(queries, ["SELECT value FROM app_meta WHERE key = ?", "SELECT summary FROM research_days ORDER BY day DESC LIMIT 14"]);

  queries.length = 0;
  const currentResponse = await send("What happened to KCB?");
  assert.equal(currentResponse.status, 200);
  assert.deepEqual(queries, ["SELECT value FROM app_meta WHERE key = ?"], "non-temporal questions must not read the archive");
});

test("research answer falls back when model fails, cites unknown IDs, or invents a target",async()=>{
  const {default:worker}=await import("../central-intelligence/worker.mjs");
  const edition={
    checkedAt:"2026-11-26T10:00:00Z",market:{status:"provider-unconfigured"},companies:[],news:{feeds:[],articles:[
      {title:"KCB Group publishes earnings",tickers:["KCB"],publisher:"Desk",url:"https://example.org/earnings"}
    ]}
  };
  const question="What do KCB earnings show?";
  const expected=answerQuestion(edition,question,"KCB");
  assert.ok(expected.citations.length>0,"fixture must produce deterministic public evidence");
  let modelCalls=0;
  for(const respond of [
    async()=>{throw new Error("synthetic provider token and stack details must stay private");},
    async()=>({response:JSON.stringify({points:[{text:"A fabricated price forecast.",sourceIds:[999]}]})}),
    async()=>({response:JSON.stringify({points:[{text:"KCB will reach KES 999; buy now.",sourceIds:[1]}]})}),
    async()=>({response:JSON.stringify({points:[{text:"KCB earnings were KES 999.",sourceIds:[1]}]})})
  ]){
    const env={CENTRAL_AI_ENABLED:"1",AI:{async run(){modelCalls++;return respond();}},DB:{prepare(query){return {bind:()=>({
      first:async()=>query.includes("INSERT")?{key:"daily-budget"}:{value:JSON.stringify(edition)}
    })};}}};
    const response=await worker.fetch(new Request("https://central.example/v1/answer",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({question,ticker:"KCB"})
    }),env);
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"no-store");
    const result=await response.json();
    assert.deepEqual(result,expected,"model failure, invalid source IDs, recommendation/target language or an unsupported KES amount must return the deterministic evidence answer");
    assert.equal(result.status,"sourced");
    assert.ok(result.citations.every(citation=>citation.url==="https://example.org/earnings"));
    assert.doesNotMatch(JSON.stringify(result),/fabricated|provider token|stack details|999|buy now/);
  }
  assert.equal(modelCalls,4,"only the synthetic model adapter should be called");
});

test("answer route omits a validly cited counterpoint with an unsupported financial claim", async () => {
  const { default: worker } = await import("../central-intelligence/worker.mjs");
  const edition = {
    checkedAt: "2026-11-26T10:00:00Z", market: { status: "provider-unconfigured" }, companies: [],
    news: { feeds: [], articles: [
      { title: "KCB Group announces earnings", tickers: ["KCB"], publisher: "Desk", url: "https://example.org/earnings-one", excerpt: "The issuer published quarterly results." },
      { title: "KCB Group quarterly results", tickers: ["KCB"], publisher: "Wire", url: "https://example.org/earnings-two", excerpt: "The report describes company performance." }
    ] }
  };
  const question = "What do KCB earnings show?";
  const expected = answerQuestion(edition, question, "KCB");
  assert.ok(expected.citations.length >= 2, "fixture must supply evidence for both model roles");
  const env = {
    CENTRAL_AI_ENABLED: "1",
    AI: { async run(model) {
      const primary = model.includes("gpt-oss");
      const text = primary ? "KCB published its results." : "KCB will reach KES 999; buy now. I recommend buying KCB.";
      return { response: JSON.stringify({ points: [{ text, sourceIds: [primary ? 1 : 2] }] }) };
    } },
    DB: { prepare(query) { return { bind: () => ({
      first: async () => query.includes("INSERT") ? { key: "daily-budget" } : { value: JSON.stringify(edition) }
    }) }; } }
  };
  const response = await worker.fetch(new Request("https://central.example/v1/answer", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, ticker: "KCB" })
  }), env);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, "ai-assisted", "an acceptable primary answer may remain after the counterpoint is rejected");
  assert.equal(result.text, "KCB published its results.", "unsupported counterpoint text must not be shown despite its valid citation ID");
  assert.ok(result.citations.every(citation => citation.url !== "https://example.org/earnings-two"),
    "citations used only by the discarded counterpoint must not be returned");
});

test("answer route retains a KES amount present in the cited excerpt", async () => {
  const { default: worker } = await import("../central-intelligence/worker.mjs");
  const edition = {
    checkedAt: "2026-11-26T10:00:00Z", market: { status: "provider-unconfigured" }, companies: [],
    news: { feeds: [], articles: [{
      title: "KCB Group announces earnings", tickers: ["KCB"], publisher: "Desk", url: "https://example.org/earnings-supported",
      excerpt: "The report says revenue was KES 999 million."
    }] }
  };
  const env = {
    CENTRAL_AI_ENABLED: "1",
    AI: { async run() { return { response: JSON.stringify({ points: [{ text: "KCB reported revenue of KES 999 million.", sourceIds: [1] }] }) }; } },
    DB: { prepare(query) { return { bind: () => ({
      first: async () => query.includes("INSERT") ? { key: "daily-budget" } : { value: JSON.stringify(edition) }
    }) }; } }
  };
  const response = await worker.fetch(new Request("https://central.example/v1/answer", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "What do KCB earnings show?", ticker: "KCB" })
  }), env);
  const result = await response.json();
  assert.equal(result.status, "ai-assisted");
  assert.equal(result.text, "KCB reported revenue of KES 999 million.");
  assert.equal(result.citations[0].excerpt, "The report says revenue was KES 999 million.");
});
