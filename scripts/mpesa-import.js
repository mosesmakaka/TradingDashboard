/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/mpesa-import.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const MAX_CSV_BYTES = 100 * 1024;
const MAX_ROWS = 500;
const MAX_STORED = 2000;
const MAX_AMOUNT_MINOR = 10000000000;
const REQUIRED_HEADERS = ["transaction_id", "date", "description", "amount", "currency"];

function failure(message, status) {
  return Object.assign(new Error(message), { status: status || 400 });
}

function parseCsv(text) {
  if (typeof text !== "string" || !text.trim()) { throw failure("Choose a non-empty CSV statement."); }
  if (new TextEncoder().encode(text).byteLength > MAX_CSV_BYTES) { throw failure("CSV statements must be 100 KB or smaller.", 413); }
  const source = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  const rows = [];
  let row = [], field = "", quoted = false, closedQuote = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closedQuote = true; }
      } else { field += char; }
      continue;
    }
    if (char === ",") {
      row.push(field); field = ""; closedQuote = false;
    } else if (char === "\r" || char === "\n") {
      row.push(field);
      if (row.some((value) => value.trim() !== "")) { rows.push(row); }
      row = []; field = ""; closedQuote = false;
      if (char === "\r" && source[i + 1] === "\n") { i++; }
    } else if (char === '"' && field === "" && !closedQuote) {
      quoted = true;
    } else {
      if (closedQuote) { throw failure("The CSV contains characters after a closing quote."); }
      field += char;
    }
  }
  if (quoted) { throw failure("The CSV contains an unclosed quoted field."); }
  row.push(field);
  if (row.some((value) => value.trim() !== "")) { rows.push(row); }
  if (rows.length < 2) { throw failure("The CSV must include a header and at least one transaction."); }
  const headers = rows.shift().map((value) => value.trim().toLowerCase());
  if (headers.length !== REQUIRED_HEADERS.length
    || new Set(headers).size !== headers.length
    || REQUIRED_HEADERS.some((header) => !headers.includes(header))) {
    throw failure("CSV headers must be exactly: transaction_id,date,description,amount,currency.");
  }
  if (rows.length > MAX_ROWS) { throw failure("A CSV can contain at most 500 transactions.", 413); }
  const index = Object.fromEntries(headers.map((header, i) => [header, i]));
  const seen = new Set();
  return rows.map((values, rowIndex) => {
    if (values.length !== headers.length) { throw failure("CSV row " + (rowIndex + 2) + " has the wrong number of columns."); }
    const id = values[index.transaction_id].trim();
    const date = values[index.date].trim();
    const description = values[index.description].trim().replace(/[\r\n\t ]+/g, " ");
    const amountText = values[index.amount].trim();
    const currency = values[index.currency].trim().toUpperCase();
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) { throw failure("CSV row " + (rowIndex + 2) + " has an invalid transaction_id."); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z"))
      || new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date) {
      throw failure("CSV row " + (rowIndex + 2) + " must use a valid YYYY-MM-DD date.");
    }
    if (!description || description.length > 200 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(description)) {
      throw failure("CSV row " + (rowIndex + 2) + " must have a description of 1–200 printable characters.");
    }
    if (!/^-?\d{1,9}(?:\.\d{1,2})?$/.test(amountText)) {
      throw failure("CSV row " + (rowIndex + 2) + " amount must be a signed KES number with at most two decimals.");
    }
    const amountMinor = Math.round(Number(amountText) * 100);
    if (!Number.isSafeInteger(amountMinor) || amountMinor === 0 || Math.abs(amountMinor) > MAX_AMOUNT_MINOR) {
      throw failure("CSV row " + (rowIndex + 2) + " amount must be between KSh 0.01 and KSh 100,000,000.");
    }
    if (currency !== "KES") { throw failure("CSV row " + (rowIndex + 2) + " currency must be KES."); }
    if (seen.has(id)) { throw failure("The CSV contains a repeated transaction_id. Remove duplicates before previewing."); }
    seen.add(id);
    return { id, date, description, amountMinor, currency };
  });
}

function sameTransaction(a, b) {
  return a.id === b.id && a.date === b.date && a.description === b.description
    && a.amountMinor === b.amountMinor && a.currency === b.currency;
}

function ensureImportGenerations(portfolio) {
  let changed = false;
  for (const record of Array.isArray(portfolio.mpesaImports) ? portfolio.mpesaImports : []) {
    if (typeof record.importGenerationId !== "string" || !record.importGenerationId) {
      record.importGenerationId = crypto.randomUUID();
      changed = true;
    }
  }
  return changed;
}

function importTransactions(portfolio, transactions, importedAt) {
  ensureImportGenerations(portfolio);
  const existing = Array.isArray(portfolio.mpesaImports) ? portfolio.mpesaImports : [];
  const byId = new Map(existing.map((item) => [item.id, item]));
  const fresh = [];
  for (const item of transactions) {
    const previous = byId.get(item.id);
    if (previous) {
      if (!sameTransaction(previous, item)) {
        throw failure("An imported transaction ID already exists with different details. Check the statement before importing.", 409);
      }
    } else {
      fresh.push(item);
      byId.set(item.id, item);
    }
  }
  if (existing.length + fresh.length > MAX_STORED) { throw failure("This account has reached the 2,000 imported-transaction limit.", 413); }
  portfolio.mpesaImports = existing.concat(fresh.map((item) => ({
    ...item, importedAt, importGenerationId: crypto.randomUUID(), reconciliation: { status: "pending" }
  })));
  return { imported: fresh.length, duplicates: transactions.length - fresh.length };
}

function reconcile(portfolio, decisions, stocks) {
  if (!Array.isArray(decisions) || decisions.length < 1 || decisions.length > MAX_ROWS) {
    throw failure("Choose at least one imported transaction to reconcile.");
  }
  const records = Array.isArray(portfolio.mpesaImports) ? portfolio.mpesaImports : [];
  const seen = new Set();
  const selected = decisions.map((decision) => {
    const id = decision && decision.id;
    if (typeof id !== "string" || seen.has(id)) { throw failure("A reconciliation contains an invalid or repeated transaction."); }
    seen.add(id);
    const record = records.find((item) => item.id === id);
    if (!record) { throw failure("An imported transaction was not found.", 404); }
    if (!record.reconciliation || record.reconciliation.status !== "pending") {
      throw failure("Only transactions awaiting review can be reconciled.", 409);
    }
    if (!["cash", "trade", "ignore"].includes(decision.action)) {
      throw failure("Choose cash adjustment, stock trade, or ignore for each selected transaction.");
    }
    return { record, decision };
  });

  for (const { record, decision } of selected) {
    if (decision.action === "cash") {
      const current = Number(portfolio.account && portfolio.account.cash);
      const updatedMinor = Math.round(current * 100) + record.amountMinor;
      if (!Number.isSafeInteger(updatedMinor) || updatedMinor < 0) {
        throw failure("This cash adjustment would make portfolio cash negative. Check the current balance and mapping.");
      }
      portfolio.account.cash = updatedMinor / 100;
      record.reconciliation = { status: "cash", appliedMinor: record.amountMinor };
    } else if (decision.action === "trade") {
      const ticker = typeof decision.ticker === "string" ? decision.ticker.trim().toUpperCase() : "";
      const side = decision.side;
      const qty = Number(decision.qty);
      const price = Number(decision.price);
      const total = Math.abs(record.amountMinor) / 100;
      if (!Object.prototype.hasOwnProperty.call(stocks || {}, ticker)) { throw failure("Choose a ticker from this account's market reference data."); }
      if ((side !== "buy" && side !== "sell") || !Number.isSafeInteger(qty) || qty < 1 || qty > 1000000
        || !Number.isFinite(price) || price <= 0 || price > 100000000
        || Math.abs(price * 100 - Math.round(price * 100)) > 1e-7) {
        throw failure("A trade needs a valid ticker, buy/sell side, whole-share quantity, and price to two decimals.");
      }
      if ((side === "buy" && record.amountMinor >= 0) || (side === "sell" && record.amountMinor <= 0)) {
        throw failure("The trade side must match the statement flow: buys are debits and sells are credits.");
      }
      const grossMinor = Math.round(qty * price * 100);
      const gross = grossMinor / 100;
      if ((side === "buy" && Math.abs(record.amountMinor) < grossMinor)
        || (side === "sell" && Math.abs(record.amountMinor) > grossMinor)) {
        throw failure("The statement amount does not fit the entered trade quantity and price after fees.");
      }
      if (side === "sell") {
        // A backdated sale must leave enough stock for every later recorded sale.
        const history = portfolio.trades.filter(trade => trade.ticker === ticker)
          .concat({ date: record.date, side, qty })
          .sort((a, b) => a.date.localeCompare(b.date));
        let shares = 0;
        for (const trade of history) {
          shares += (trade.side === "sell" ? -1 : 1) * Number(trade.qty);
          if (shares < 0) throw failure("The entered sell quantity is greater than the shares held on this or a later trade date.");
        }
      }
      const tradeId = "mpesa-" + record.id;
      if (portfolio.trades.some((trade) => trade.id === tradeId)) {
        throw failure("A trade with this imported transaction ID already exists.", 409);
      }
      portfolio.trades.push({
        id: tradeId, date: record.date, ticker, side, qty, price, total
      });
      record.reconciliation = { status: "trade", tradeId };
    } else {
      record.reconciliation = { status: "ignored" };
    }
  }
  return { reconciled: selected.length };
}

function deleteImports(portfolio) {
  const records = Array.isArray(portfolio.mpesaImports) ? portfolio.mpesaImports : [];
  let reversedCash = 0;
  const importedTradeIds = new Set();
  records.forEach((record) => {
    const reconciliation = record.reconciliation || {};
    if (reconciliation.status === "cash") {
      reversedCash += reconciliation.appliedMinor;
    } else if (reconciliation.status === "trade") {
      importedTradeIds.add(reconciliation.tradeId);
    }
  });
  const kept = portfolio.trades.filter(trade => !importedTradeIds.has(trade.id));
  const affected = new Set(portfolio.trades.filter(trade => importedTradeIds.has(trade.id)).map(trade => trade.ticker));
  const balances = new Map();
  for (const trade of kept.filter(row => affected.has(row.ticker)).sort((a,b) => a.date.localeCompare(b.date))) {
    const balance = (balances.get(trade.ticker) || 0) + (trade.side === "sell" ? -trade.qty : Number(trade.qty));
    if (balance < 0) throw failure("A remaining sale depends on imported shares. Review that sale before removing the import.",409);
    balances.set(trade.ticker,balance);
  }
  if (reversedCash) {
    const cashMinor = Math.round(Number(portfolio.account.cash)*100) - reversedCash;
    if (!Number.isSafeInteger(cashMinor) || cashMinor < 0) throw failure("The imported cash is already in use. Review dependent entries before removing the import.",409);
    portfolio.account.cash = cashMinor/100;
  }
  portfolio.trades = kept;
  delete portfolio.mpesaImports;
  return { deleted: records.length, reversedCashMinor: reversedCash, removedTrades: importedTradeIds.size };
}

module.exports = { parseCsv, sameTransaction, ensureImportGenerations, importTransactions, reconcile, deleteImports };
