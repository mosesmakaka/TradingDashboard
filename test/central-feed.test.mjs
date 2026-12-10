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

test("research answer falls back to deterministic cited evidence when model output fails validation",async()=>{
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
    async()=>({response:JSON.stringify({points:[{text:"A fabricated price forecast.",sourceIds:[999]}]})})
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
    assert.deepEqual(result,expected,"model failure or unverifiable source IDs must return the deterministic evidence answer");
    assert.equal(result.status,"sourced");
    assert.ok(result.citations.every(citation=>citation.url==="https://example.org/earnings"));
    assert.doesNotMatch(JSON.stringify(result),/fabricated|provider token|stack details|999/);
  }
  assert.equal(modelCalls,2,"only the synthetic model adapter should be called");
});
