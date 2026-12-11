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
    assert.equal(flat.anomalyStatus,"constant_baseline");
});

test("radar median retains finite large baseline moves", () => {
    const low=1e-308;
    const prices=[low];
    for (const [first,second] of [[1.2e306,1.35e306],[1.4e306,1.5e306],[1.55e306,1.6e306]]) {
        const middle=low*first;
        prices.push(middle,middle*second,low);
    }
    prices.push(low*1.7e306,low,low,low);
    const snapshots=prices.map((price,index)=>({date:`2026-06-${String(index+1).padStart(2,"0")}`,
        source:"synthetic",quotes:{AAA:{price}}}));
    const report=radar(snapshots,{});
    const row=report.rows.find(item=>item.ticker==="AAA");
    assert.equal(row.baselineCount,12);
    assert.ok(Number.isFinite(row.anomalyScore));
});

test("radar exposes an unrepresentable standardized score instead of a negative signal", () => {
    const prices=Array.from({length:22},(_,i)=>i===21?1e306:(i%2===0?1:1+Number.EPSILON));
    const snapshots=prices.map((price,i)=>{
        const date=`2026-01-${String(i+1).padStart(2,"0")}`;
        return {date,asOf:`${date}T10:00:00+03:00`,source:"synthetic",quotes:{AAA:{price}}};
    });
    const result=radar(snapshots);
    const row=result.rows[0];
    assert.equal(result.status,"available");
    assert.equal(row.baselineCount,20);
    assert.equal(row.anomalyStatus,"numeric_out_of_range");
    assert.equal(row.anomalyScore,null);
    assert.equal(row.unusual,false);
});

test("radar identifies insufficient history and missing source for an unavailable score", () => {
    const short=radar(prices.snapshots.slice(0,10),prices.stocks).rows.find(row=>row.ticker==="AAA");
    assert.equal(short.baselineCount,8);
    assert.equal(short.anomalyStatus,"insufficient_baseline");

    const noSource=radar(prices.snapshots.map(snapshot=>({...snapshot,source:undefined})),prices.stocks)
        .rows.find(row=>row.ticker==="AAA");
    assert.equal(noSource.anomalyStatus,"missing_source");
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
        {snapshots:[{date:"2026-11-01",source:"synthetic",quotes:{AAA:{price:1.005}}},{date:"2026-11-02",source:"synthetic",quotes:{AAA:{price:1.015}}}]},
        "2026-11-01","2026-11-02");
    assert.deepEqual(report.points.map(p=>p.equityMinor),[101,102]);
    assert.equal(report.gainMinor,1);
    const preview = await handle({method:"POST",trusted:true,path:prefix+"/order-preview",
        readBody:()=>({ticker:"AAA",quantity:1,side:"buy",price:1.005,feePct:0}),load:()=>({portfolio,prices})});
    assert.deepEqual([preview.result.gross,preview.result.cashAfter],[1.01,98.99]);
});
