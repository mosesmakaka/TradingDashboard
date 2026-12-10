/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : test/alpha-intelligence.test.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const {readFileSync} = require("node:fs");
const {resolve} = require("node:path");
const {radar, screenRadar, parseScreen} = require("../public/js/market-history");
const {handle,prefix} = require("../scripts/research");
const {performance} = require("../scripts/performance-ledger");

const prices = {stocks:{AAA:{sector:"Banking and Finance"}},snapshots:Array.from({length:12}, (_,index) => ({
    date:`2026-11-${String(index+1).padStart(2,"0")}`,source:"fixture",
    quotes:{AAA:{price:index===11?120:index%2===0?100:101}, BBB:{price:10}, CCC:{price:4}}
}))};
prices.snapshots[11].quotes.CCC.asOf = "2026-11-11";
const portfolio = {account:{cash:100},trades:[]};

test("radar measures a held-out move and leaves flat or stale evidence explicit", () => {
    const report = radar(prices.snapshots,prices.stocks);
    assert.deepEqual([report.observedSymbols,report.paired,report.status],[3,2,"incomplete"]);
    const [move,flat] = report.rows;
    assert.equal(move.ticker,"AAA");
    assert.equal(move.asOf,"2026-11-12");
    assert.equal(move.baselineCount,10);
    assert.ok(Math.abs(move.changePct-20)<1e-10);
    assert.ok(move.anomalyScore>13 && move.anomalyScore<14);
    assert.equal(move.unusual,true);
    assert.equal(flat.anomalyScore,null);
});

test("screen applies typed intersecting filters and preserves quoted sectors", () => {
    const report = radar(prices.snapshots,prices.stocks);
    assert.deepEqual(screenRadar(report,'gain above 2% and sector "Banking and Finance" and unusual moves').rows.map(r=>r.ticker),["AAA"]);
    assert.deepEqual(screenRadar(report,"loss below 2%").rows,[]);
    for (const input of ['price above 3%','gain above 2 USD','buy the best stock','gain above 2% and','sector "open']) {
        assert.throws(()=>parseScreen(input));
    }
});

test("Node routes preserve validation and match the engine loaded by iOS", async () => {
    const context = vm.createContext({});
    for (const name of ["public/js/calc.js","public/js/market-history.js","ios/ZiidiAssist/DashboardAdapter.js"]) {
        vm.runInContext(readFileSync(resolve(__dirname,"..",name),"utf8"),context);
    }
    const {alphaRadar} = JSON.parse(context.dashboardModel(JSON.stringify(portfolio),JSON.stringify(prices)));
    const args = {method:"POST",trusted:true,path:prefix+"/radar",readBody:()=>({}),load:()=>({portfolio,prices})};
    assert.deepEqual((await handle(args)).result,alphaRadar);
    await assert.rejects(handle({...args,path:prefix+"/screener",readBody:()=>({query:"invalid"}),load:()=>assert.fail("loaded before validating")}),{status:400});
    await assert.rejects(handle({...args,path:prefix+"/screener",trusted:false}),{status:403});
    const screened = await handle({...args,path:prefix+"/screener",readBody:()=>({query:"unusual moves"})});
    assert.equal(screened.result.rows.length,1);
});

test("statement valuations and previews round decimal half cents without binary multiplication", async () => {
    const report = performance({account:{cash:0},trades:[],performanceLedger:[
        {id:"open",type:"opening",date:"2026-11-01",cashMinor:0,holdings:{AAA:1}}]},
        {snapshots:[{date:"2026-11-01",quotes:{AAA:{price:1.005}}},{date:"2026-11-02",quotes:{AAA:{price:1.015}}}]},
        "2026-11-01","2026-11-02");
    assert.deepEqual(report.points.map(p=>p.equityMinor),[101,102]);
    assert.equal(report.gainMinor,1);
    const preview = await handle({method:"POST",trusted:true,path:prefix+"/order-preview",
        readBody:()=>({ticker:"AAA",quantity:1,side:"buy",price:1.005,feePct:0}),load:()=>({portfolio,prices})});
    assert.deepEqual([preview.result.gross,preview.result.cashAfter],[1.01,98.99]);
});
