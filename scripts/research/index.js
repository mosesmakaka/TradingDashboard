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
const market = require("./market.js");
const prefix = "/api/v1/research";
const features = {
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
    return {shares, byCash, byRisk, entryCost:money(shares*unitCost), modeledStopLoss:money(shares*risk)};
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
      fills.push({price,quantity}); remaining -= quantity; gross += quantity*price;
    }
    const filled = v.quantity-remaining;
    return {capturedAt:book.capturedAt || null, filled, remaining, gross:money(gross), averagePrice:filled?gross/filled:null, fills};
  }
  const latest = days.at(-1)?.quotes || new Map();
  const {rows} = calc.buildPositions(p.trades, Object.fromEntries(latest));
  const holding = rows.find(row => row.ticker === v.ticker);
  if (tool === "order-preview") {
    const gross = money(v.price*v.quantity), fees = money(gross*fee);
    const cashAfter = money(cash + (v.side === "buy" ? -gross-fees : gross-fees));
    const sharesAfter = (holding?.shares || 0) + (v.side === "buy" ? v.quantity : -v.quantity);
    return {gross, fees, cashAfter, sharesAfter, affordable:cashAfter>=0, inventoryAvailable:sharesAfter>=0};
  }
  if (tool === "exit-targets") return {rows:rows.map(row => ({ticker:row.ticker, shares:row.shares,
    breakEvenPrice:row.avg/(1-fee), targetPrice:row.avg*(1+v.returnPct/100)/(1-fee)}))};
  const missing = rows.filter(row => !latest.has(row.ticker)).map(row => row.ticker);
  if (missing.length) return {status:"missing_valuation", missing};
  const holdings = rows.reduce((sum,row) => sum+row.val,0), equity = holdings+cash;
  if (tool === "concentration") {
    const hhi = rows.reduce((sum,row) => sum+(row.val/holdings)**2,0);
    return {holdingsValue:money(holdings), cash, equity:money(equity), holdingsHHI:holdings?hhi:null,
      effectiveHoldings:hhi?1/hhi:null, rows:rows.map(row => ({ticker:row.ticker,weightOfEquityPct:equity?100*row.val/equity:null}))};
  }
  if (tool === "stress") {
    if (v.ticker && !holding) return {status:"no_position"};
    const change = (v.ticker ? holding.val : holdings)*v.shockPct/100;
    return {equity:money(equity), change:money(change), stressedEquity:money(equity+change)};
  }
  const quote = latest.get(v.ticker);
  if (!quote || equity <= 0) return {status:!quote?"missing_quote":"empty_account"};
  const delta = equity*v.targetPct/100 - (holding?.val || 0);
  return {targetPct:v.targetPct, currentPct:100*(holding?.val || 0)/equity, valueGap:money(delta),
    wholeShareGap:Math.trunc(delta/quote.price), price:quote.price};
}
async function handle({path,method,trusted,readBody,load}) {
  if (path === prefix && method === "GET") return {version:1, tools:catalog};
  const tool = path.slice(prefix.length+1);
  if (!Object.hasOwn(features, tool)) fail("Unknown research tool.",404);
  if (method !== "POST") fail("Use POST for a research calculation.",405);
  if (!trusted) fail("Request origin not allowed.",403);
  const input = await readBody();
  validate(tool,input);
  const {portfolio,prices} = await load();
  const days = market.sessions(prices.snapshots);
  const result = marketTools.has(tool) ? market.analyze(tool,days,input) : plan(tool,portfolio,days,input);
  const latest = days.at(-1);
  return {version:1, tool, inputs:input, currency:portfolio.account.currency || "KES", quoteDate:latest?.date ?? null,
    sources:[...new Set(Array.from(latest?.quotes.values() || [], q => q.source).filter(Boolean))],
    cashAsOf:portfolio.account.cashAsOf ?? null, result};
}
module.exports = {prefix,handle};
