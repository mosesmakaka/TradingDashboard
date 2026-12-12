/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/research/index.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const calc = require("../../public/js/calc.js");
const {decimalUnits} = require("../money");
const market = require("./market.js");
const { radar, parseScreen, screenRadar, alphaCapabilities, MAX_SUPPORTED_QUOTE_PRICE } = require("../../public/js/market-history.js");
const prefix = "/api/v1/research";
const features = {
  radar: [], screener: ["query"],
  breadth: [], movers: [], momentum: ["ticker","periods"], drawdown: ["ticker","periods"],
  breakout: ["ticker","periods"], "relative-strength": ["ticker","benchmark","periods"],
  correlation: ["ticker","benchmark","periods"], concentration: [], stress: ["shockPct","ticker?"],
  "exit-targets": ["feePct","returnPct"], "allocation-drift": ["ticker","targetPct"],
  "position-size": ["entry","stop","riskBudget","feePct"], "reward-risk": ["entry","stop","target","feePct"],
  "book-fill": ["ticker","side","quantity"], "order-preview": ["ticker","side","quantity","price","feePct"]
};
const catalog = Object.entries(features).map(([tool, fields]) => ({tool, fields}));
const marketTools = new Set(["breadth","movers","momentum","drawdown","breakout","relative-strength","correlation"]);
function fail(message, status = 400) { throw Object.assign(new Error(message), {status}); }
function representableMoney(value) {
  return Number.isFinite(value) && decimalUnits(value)!==null;
}
const ranges = {
  periods:[1,89], feePct:[0,50], returnPct:[0,1000], shockPct:[-100,1000], targetPct:[0,100],
  entry:[0.0001,1e8], stop:[0.0001,1e8], target:[0.0001,1e8], price:[0.0001,1e8],
  riskBudget:[0,1e12], quantity:[1,1e7]
};
function validate(tool, input) {
  if (!Object.hasOwn(features, tool)) fail("Unknown research tool.",404);
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Expected a JSON object.");
  const fields = features[tool].map(key => key.replace("?",""));
  if (Object.keys(input).some(key => !fields.includes(key))) fail("Unexpected input field.");
  for (const key of fields) {
    const value = input[key];
    if (tool === "stress" && key === "ticker" && value === undefined) continue;
    if (key === "ticker" || key === "benchmark") {
      if (typeof value !== "string" || !/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(value)) fail("Enter an uppercase listing symbol.");
    } else if (key === "query") {
      try { parseScreen(value); } catch (error) { fail(error.message); }
    } else if (key === "side") {
      if (!["buy","sell"].includes(value)) fail("Side must be buy or sell.");
    } else {
      const [min,max] = ranges[key];
      if (!Number.isFinite(value) || value < min || value > max || (["periods","quantity"].includes(key) && !Number.isInteger(value))) fail("Invalid " + key + ".");
    }
  }
  if (input.benchmark === input.ticker && input.benchmark) fail("Select two different symbols.");
  if (input.stop >= input.entry) fail("Stop must be below entry for a long position.");
  if (input.target <= input.entry) fail("Target must be above entry.");
}
function plan(tool, p, days, v) {
  const cash = p.account.cash, fee = v.feePct / 100;
  const money = value => Math.round((value + Number.EPSILON)*100)/100;
  if (tool === "position-size" || tool === "reward-risk") {
    const unitCost = v.entry*(1+fee), risk = unitCost - v.stop*(1-fee);
    if (tool === "reward-risk") {
      const reward = v.target*(1-fee) - unitCost;
      return {riskPerShare:risk, rewardPerShare:reward, rewardRisk:reward/risk};
    }
    const byRisk = Math.floor(v.riskBudget/risk), byCash = Math.floor(Math.max(0,cash)/unitCost);
    const shares = Math.min(byRisk,byCash);
    const entryCost=shares*unitCost, modeledStopLoss=shares*risk;
    if (![byRisk,byCash,shares].every(Number.isSafeInteger) ||
      !representableMoney(entryCost) || !representableMoney(modeledStopLoss)) return {status:"numeric_out_of_range"};
    return {shares, byCash, byRisk, entryCost:money(entryCost), modeledStopLoss:money(modeledStopLoss)};
  }
  if (tool === "book-fill") {
    const book = p.orderBook;
    if (!book || book.ticker !== v.ticker) return {status:"book_unavailable"};
    const levels = (v.side === "buy" ? book.offers : book.bids) || [];
    const valid = levels.filter(([price,size]) => Number.isFinite(price) && price>0 && Number.isSafeInteger(size) && size>0);
    valid.sort((a,b) => v.side === "buy" ? a[0]-b[0] : b[0]-a[0]);
    let remaining = v.quantity, gross = 0;
    const fills = [];
    for (const [price,size] of valid) {
      if (!remaining) break;
      const quantity = Math.min(size,remaining);
      const nextGross = gross + quantity*price;
      if (!Number.isFinite(nextGross) || decimalUnits(nextGross)===null) return {status:"numeric_out_of_range"};
      fills.push({price,quantity}); remaining -= quantity; gross = nextGross;
    }
    const filled = v.quantity-remaining;
    return {capturedAt:book.capturedAt || null, filled, remaining, gross:money(gross), averagePrice:filled?gross/filled:null, fills};
  }
  const latest = days.at(-1)?.quotes || new Map();
  const {rows} = calc.buildPositions(p.trades, Object.fromEntries(latest));
  const holding = rows.find(row => row.ticker === v.ticker);
  if (tool === "order-preview") {
    const grossMinor = decimalUnits(v.price,v.quantity);
    const feesMinor = decimalUnits(v.feePct,grossMinor,-2);
    const cashMinor = decimalUnits(cash);
    if (grossMinor===null || feesMinor===null || cashMinor===null) return {status:"amount_out_of_range"};
    const cashAfterMinor = cashMinor + (v.side === "buy" ? -grossMinor-feesMinor : grossMinor-feesMinor);
    const sharesAfter = (holding?.shares || 0) + (v.side === "buy" ? v.quantity : -v.quantity);
    if (!Number.isSafeInteger(cashAfterMinor) || !Number.isSafeInteger(sharesAfter)) return {status:"amount_out_of_range"};
    return {gross:grossMinor/100, fees:feesMinor/100, cashAfter:cashAfterMinor/100, sharesAfter,
      affordable:cashAfterMinor>=0, inventoryAvailable:sharesAfter>=0};
  }
  if (tool === "exit-targets") return {rows:rows.map(row => ({ticker:row.ticker, shares:row.shares,
    breakEvenPrice:row.avg/(1-fee), targetPrice:row.avg*(1+v.returnPct/100)/(1-fee)}))};
  const missing = rows.filter(row => !latest.has(row.ticker)).map(row => row.ticker);
  if (missing.length) return {status:"missing_valuation", missing};
  if (tool === "stress" && v.ticker && !holding) return {status:"no_position"};
  // buildPositions intentionally falls back to the last trade price when a
  // quote is outside the product's supported mark range. Research scenarios
  // must not present that fallback as if it were the current market valuation.
  if (rows.some(row => latest.get(row.ticker)?.price > MAX_SUPPORTED_QUOTE_PRICE)) {
    return {status:"numeric_out_of_range"};
  }
  const holdings = rows.reduce((sum,row) => sum+row.val,0), equity = holdings+cash;
  if (tool === "concentration") {
    const hhi = rows.reduce((sum,row) => sum+(row.val/holdings)**2,0);
    const effectiveHoldings=hhi?1/hhi:null;
    const weightedRows=rows.map(row => ({ticker:row.ticker,weightOfEquityPct:equity?100*row.val/equity:null}));
    if (![holdings,cash,equity].every(representableMoney) || !Number.isFinite(hhi) ||
      (effectiveHoldings!==null && !Number.isFinite(effectiveHoldings)) ||
      weightedRows.some(row => row.weightOfEquityPct!==null && !Number.isFinite(row.weightOfEquityPct))) {
      return {status:"numeric_out_of_range"};
    }
    return {holdingsValue:money(holdings), cash, equity:money(equity), holdingsHHI:holdings?hhi:null,
      effectiveHoldings, rows:weightedRows};
  }
  if (tool === "stress") {
    const change = (v.ticker ? holding.val : holdings)*v.shockPct/100;
    const stressedEquity=equity+change;
    if (![equity,change,stressedEquity].every(representableMoney)) return {status:"numeric_out_of_range"};
    return {equity:money(equity), change:money(change), stressedEquity:money(stressedEquity)};
  }
  const quote = latest.get(v.ticker);
  if (!quote || equity <= 0) return {status:!quote?"missing_quote":"empty_account"};
  if (quote.price > MAX_SUPPORTED_QUOTE_PRICE) return {status:"numeric_out_of_range"};
  const delta = equity*v.targetPct/100 - (holding?.val || 0);
  const currentPct=100*(holding?.val || 0)/equity, wholeShareGap=Math.trunc(delta/quote.price);
  if (!representableMoney(equity) || !representableMoney(delta) || !Number.isFinite(currentPct) ||
    !Number.isSafeInteger(wholeShareGap) || !Number.isFinite(quote.price) || quote.price<=0) {
    return {status:"numeric_out_of_range"};
  }
  return {targetPct:v.targetPct, currentPct, valueGap:money(delta), wholeShareGap, price:quote.price};
}
async function handle({path,method,trusted,readBody,load,readOnlyGet=false}) {
  if (path === prefix && method === "GET") return {version:1, tools:catalog.filter(tool => !["radar","screener"].includes(tool.tool)), alpha: {tools:catalog.filter(tool => ["radar","screener"].includes(tool.tool)), capabilities:alphaCapabilities}};
  const tool = path.slice(prefix.length+1);
  if (!Object.hasOwn(features, tool)) fail("Unknown research tool.",404);
  if (method !== "POST" && !(method === "GET" && readOnlyGet)) fail("Use POST for a research calculation.",405);
  // GET is an additive read-only alias. Query parameters are validated exactly
  // like JSON fields; existing POST clients remain unchanged. No tenant read
  // occurs before validation. GET has no request body and needs no write origin.
  if (!trusted && method === "POST") fail("Request origin not allowed.",403);
  const input = await readBody();
  validate(tool,input);
  const {portfolio,prices} = await load();
  if (tool === "radar" || tool === "screener") {
    const report = radar(prices.snapshots, prices.stocks);
    const result = tool === "screener" ? {...report, ...screenRadar(report,input.query)} : report;
    return {version:1, tool, inputs:input, currency:"KES", quoteDate:report.quoteDate,
      sources:[...new Set(report.rows.map(row => row.source).filter(Boolean))], cashAsOf:null, result};
  }
  const days = market.sessions(prices.snapshots);
  const provenance = marketTools.has(tool) ? market.sourceCoverage(tool,days,input) : null;
  const result = marketTools.has(tool) ? market.analyze(tool,days,input,provenance) : plan(tool,portfolio,days,input);
  const latest = days.at(-1);
  return {version:1, tool, inputs:input, currency:portfolio.account.currency || "KES", quoteDate:latest?.date ?? null,
    ...(provenance?.status === "consistent" && provenance.sources.length > 1 ? {sourceCoverage:provenance.sourceCoverage} : {}),
    sources:provenance ? provenance.sources : [...new Set(Array.from(latest?.quotes.values() || [], q => q.source).filter(Boolean))],
    cashAsOf:portfolio.account.cashAsOf ?? null, result};
}
module.exports = {prefix,handle};
