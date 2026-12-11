/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/performance-ledger.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const {decimalUnits} = require("./money");
const {sessions} = require("./research/market");
const prefix = "/api/v1/ledger";
const maximumEntries = 5000;
const fields = {
  opening:["cashMinor","holdings"], checkpoint:["cashMinor","holdings"],
  deposit:["amountMinor"], withdrawal:["amountMinor"], dividend:["ticker","amountMinor"],
  classification:["receiptId","receiptGenerationId","category"], fee:["amountMinor"], tax:["amountMinor"], split:["ticker","numerator","denominator"], void:["targetId"]
};
function fail(message,status=400) { throw Object.assign(new Error(message),{status}); }
function day(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0,10)!==value) fail("Use a valid calendar date in YYYY-MM-DD format.");
  return value;
}
function integer(value,min=0,max=1e13) {
  if (!Number.isSafeInteger(value) || value<min || value>max) fail("Amount, quantity or split ratio is outside its allowed range.");
  return value;
}
function symbol(value) {
  if (typeof value!=="string" || !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(value)) fail("Invalid listing symbol.");
  return value;
}
function id(value) {
  if (typeof value!=="string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value)) fail("Supply a stable entry ID.");
  return value;
}
function normalize(raw) {
  if (!raw || !Object.hasOwn(fields,raw.type) || typeof raw.type!=="string") fail("Unknown ledger entry type.");
  const entry={id:id(raw.id),type:raw.type,date:day(raw.date)};
  const allowed=fields[entry.type];
  if (Object.keys(raw).some(key=>!Object.hasOwn(entry,key) && !allowed.includes(key))) fail("Unexpected ledger field.");
  for (const key of allowed) {
    const v=raw[key];
    if (key==="holdings") {
      if (!v || typeof v!=="object" || Array.isArray(v) || Object.keys(v).length>500) fail("Supply a symbol-to-quantity map.");
      entry.holdings=Object.fromEntries(Object.keys(v).sort().map(k=>[symbol(k),integer(v[k],1,1e9)]));
    } else if (key==="ticker") entry[key]=symbol(v);
    else if (key==="category") {
      if (!["deposit","withdrawal","dividend","fee","tax"].includes(v)) fail("Invalid receipt category.");
      entry[key]=v;
    } else if (key==="receiptId") {
      if (typeof v!=="string" || !v.length || v.length>128) fail("Invalid receipt ID.");
      entry[key]=v;
    } else if (key==="receiptGenerationId") {
      if (v===undefined || v===null || v==="") continue;
      if (typeof v!=="string" || v.length>80) fail("Invalid receipt generation.");
      entry[key]=v;
    } else if (key==="targetId") entry[key]=id(v);
    else entry[key]=integer(v,key==="cashMinor"?0:1,["numerator","denominator"].includes(key)?1e6:1e13);
  }
  return entry;
}
function active(entries) {
  const voids=new Set(entries.filter(e=>e.type==="void").map(e=>e.targetId));
  return entries.filter(e=>e.type!=="void" && !voids.has(e.id));
}
function append(portfolio,raw) {
  const entry=normalize(raw), entries=portfolio.performanceLedger || [];
  const existing=entries.find(e=>e.id===entry.id);
  if (existing) {
    if (JSON.stringify(existing)!==JSON.stringify(entry)) fail("Entry ID already has different details.",409);
    return {created:false,entry:existing};
  }
  if (entries.length>=maximumEntries) fail("Ledger entry limit reached.",413);
  const current=active(entries);
  if (entry.type==="classification") {
    const receipt=(portfolio.mpesaImports || []).find(r=>r.id===entry.receiptId && r.reconciliation?.status==="cash");
    if (!receipt || entry.date!==receipt.date || (receipt.importGenerationId || "")!==(entry.receiptGenerationId || "")
      || (receipt.reconciliation.appliedMinor>0)!==["deposit","dividend"].includes(entry.category)) {
      fail("The receipt changed or the category and date do not match the reconciled cash receipt. Reload and try again.",409);
    }
    if (current.some(e=>e.type==="classification" && e.receiptId===entry.receiptId
      && (e.receiptGenerationId || "")===(entry.receiptGenerationId || ""))) fail("Receipt already classified.",409);
  }
  if (entry.type==="void") {
    const target=current.find(e=>e.id===entry.targetId);
    if (!target || entry.date<target.date) fail("Choose an active entry and a correction date on or after its effective date.",409);
  }
  if (entry.type==="opening" && current.some(e=>e.type==="opening")) fail("An active opening statement already exists.",409);
  if (entry.type==="checkpoint" && current.some(e=>e.type==="checkpoint" && e.date===entry.date)) fail("A checkpoint already exists for this date.",409);
  const updated=[...entries,entry];
  if (new TextEncoder().encode(JSON.stringify(updated)).byteLength>512*1024) fail("Historical ledger storage limit reached.",413);
  portfolio.performanceLedger=updated;
  return {created:true,entry};
}
const daysBetween=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
function performance(portfolio,prices,from,to) {
  day(from); day(to);
  if (from>=to) fail("The end date must follow the start date.");
  const entries=active(portfolio.performanceLedger || []);
  const opening=entries.find(e=>e.type==="opening");
  const base={from,to,gainMinor:null,returnPct:null,currency:portfolio.account.currency || "KES",method:"modified_dietz_end_of_day_flows"};
  if (!opening || opening.date>from) return {...base,status:"opening_statement_required"};
  const holdings=new Map(Object.entries(opening.holdings));
  let cash=opening.cashMinor, flow=0, weightedFlow=0, dividends=0, fees=0, taxes=0;
  const pricesByDay=new Map(sessions(prices.snapshots).map(s=>[s.date,s.quotes]));
  const calendar=new Map();
  function schedule(e) {
    if ((e.date>opening.date || (e.date===opening.date && e.type==="checkpoint")) && e.date<=to) {
      if (!calendar.has(e.date)) calendar.set(e.date,[]);
      calendar.get(e.date).push(e);
    }
  }
  const classificationKey=(receiptId,generationId)=>receiptId+"\u0000"+(generationId || "");
  const classifications=new Map(entries.filter(e=>e.type==="classification")
    .map(e=>[classificationKey(e.receiptId,e.receiptGenerationId),e.category]));
  for (const e of entries) if (!["opening","classification"].includes(e.type)) schedule(e);
  for (const t of portfolio.trades || []) schedule({...t,type:"trade"});
  for (const receipt of portfolio.mpesaImports || []) {
    if (receipt.reconciliation?.status==="cash") schedule({
      type:classifications.get(classificationKey(receipt.id,receipt.importGenerationId)) || "unclassified",
      date:receipt.date,signedAmount:receipt.reconciliation.appliedMinor,id:receipt.id
    });
  }
  // A statement covers all entries and executions through the close of its date.
  // Snapshots on intermediate dates are optional; both endpoints must price every holding.
  const dates=new Set([from,to,...calendar.keys(),...Array.from(pricesByDay.keys()).filter(d=>d>=from && d<=to)]);
  const points=[], checkpoints=[], quoteSources=new Map(), period=daysBetween(from,to);
  const order={split:0,trade:1,checkpoint:3};
  for (const date of [...dates].sort()) {
    const events=calendar.get(date) || [];
    events.sort((a,b)=>(order[a.type]??2)-(order[b.type]??2));
    for (const e of events) {
      const shares=holdings.get(e.ticker)||0;
      if (e.type==="checkpoint") {
        const matches=cash===e.cashMinor && Object.keys(e.holdings).length===holdings.size &&
          Object.entries(e.holdings).every(([ticker,qty])=>holdings.get(ticker)===qty);
        checkpoints.push({date,matches});
        if (!matches) return {...base,status:"statement_mismatch",date,checkpoints};
      } else if (e.type==="split") {
        const product=shares*e.numerator, quantity=product/e.denominator;
        if (!Number.isSafeInteger(product) || !Number.isSafeInteger(quantity)) return {...base,status:"fractional_or_unsupported_split",date,ticker:e.ticker};
        if (quantity) holdings.set(e.ticker,quantity);
      } else if (e.type==="trade") {
        const side=e.side??"buy", sell=side==="sell";
        if (!["sell","buy"].includes(side) || !Number.isSafeInteger(e.qty) || e.qty<=0 || !Number.isFinite(e.total) || e.total<=0) return {...base,status:"invalid_trade",date,id:e.id};
        const quantity=shares+(sell?-e.qty:e.qty);
        if (!Number.isSafeInteger(quantity) || quantity<0) return {...base,status:"invalid_inventory",date,ticker:e.ticker};
        if (quantity) holdings.set(e.ticker,quantity); else holdings.delete(e.ticker);
        const totalMinor=decimalUnits(e.total);
        if (totalMinor===null || totalMinor===0) return {...base,status:"invalid_trade",date,id:e.id};
        cash+=(sell?1:-1)*totalMinor;
      } else {
        if (e.type==="unclassified" && date>from) return {...base,status:"receipt_classification_required",date,receiptId:e.id};
        const amount=e.signedAmount ?? ((["withdrawal","fee","tax"].includes(e.type)?-1:1)*e.amountMinor);
        if (!Number.isSafeInteger(amount)) return {...base,status:"invalid_amount",date};
        cash+=amount;
        if (date>from) {
          if (["deposit","withdrawal"].includes(e.type)) {
            flow+=amount;
            weightedFlow+=amount*daysBetween(date,to)/period;
          } else if (e.type==="dividend") dividends+=amount;
          else if (e.type==="fee") fees-=amount;
          else if (e.type==="tax") taxes-=amount;
        }
      }
      // Check each event, not only the date's final balance: unsafe intermediate
      // totals can lose integer precision and later appear safe after an offsetting flow.
      if (cash<0 || !Number.isSafeInteger(cash)) return {...base,status:"invalid_cash_balance",date};
    }
    if (date<from) continue;
    let equity=cash;
    const missing=[];
    for (const [ticker,qty] of holdings) {
      const quote=pricesByDay.get(date)?.get(ticker);
      if (!quote) missing.push(ticker);
      else {
        const coverage=quoteSources.get(ticker)||{sources:new Set(),unattributedObservations:0};
        if (typeof quote.source === "string" && quote.source.trim()) coverage.sources.add(quote.source.trim());
        else coverage.unattributedObservations++;
        quoteSources.set(ticker,coverage);
        const valueMinor=decimalUnits(quote.price,qty);
        if (valueMinor===null) return {...base,status:"valuation_out_of_range",date};
        equity+=valueMinor;
      }
    }
    if (!Number.isSafeInteger(equity)) return {...base,status:"valuation_out_of_range",date};
    points.push({date,cashMinor:cash,equityMinor:missing.length?null:equity,missing});
  }
  const start=points[0].equityMinor, end=points.at(-1).equityMinor;
  const sourceCoverage=[...quoteSources].map(([ticker,coverage])=>({ticker,
    sources:[...coverage.sources].sort(),unattributedObservations:coverage.unattributedObservations
  })).sort((a,b)=>a.ticker.localeCompare(b.ticker));
  const result={...base,openingDate:opening.date,checkpoints,points,sourceCoverage,netExternalFlowMinor:flow,dividendsMinor:dividends,feesMinor:fees,taxesMinor:taxes};
  if (start===null || end===null) return {...result,status:"missing_endpoint_quotes",gainMinor:null,returnPct:null};
  if (sourceCoverage.some(item=>item.sources.length>1)) return {...result,status:"mixed_sources",gainMinor:null,returnPct:null};
  if (sourceCoverage.some(item=>item.unattributedObservations>0 || item.sources.length===0)) return {...result,status:"source_unavailable",gainMinor:null,returnPct:null};
  const gain=end-start-flow, capital=start+weightedFlow;
  if (![flow,gain,dividends,fees,taxes].every(Number.isSafeInteger)) return {...base,status:"period_totals_out_of_range"};
  return {...result,status:capital>0?"ok":"nonpositive_weighted_capital",gainMinor:gain,returnPct:capital>0?100*gain/capital:null};
}
async function handle({url,method,trusted,readBody,loadPortfolio,loadPrices,writeEntry}) {
  if (url.pathname===prefix+"/entries") {
    if (method==="GET") return {status:200,body:{version:1,entries:(await loadPortfolio()).performanceLedger || []}};
    if (method!=="POST") fail("Use GET or POST.",405);
    if (!trusted) fail("Request origin not allowed.",403);
    const result=await writeEntry(normalize(await readBody()));
    return {status:result.created?201:200,body:result};
  }
  if (url.pathname!==prefix+"/performance") fail("Unknown ledger endpoint.",404);
  if (method!=="GET") fail("Use GET.",405);
  const from=day(url.searchParams.get("from")),to=day(url.searchParams.get("to"));
  const [portfolio,prices]=await Promise.all([loadPortfolio(),loadPrices()]);
  return {status:200,body:performance(portfolio,prices,from,to)};
}
module.exports={prefix,append,performance,handle};
