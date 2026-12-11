/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/market-data.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const {MAX_SUPPORTED_QUOTE_PRICE} = require("../public/js/market-history.js");
const MAX_SUPPORTED_QUOTE_CHANGE = MAX_SUPPORTED_QUOTE_PRICE;
const EXCHANGE = "NSE";
const CACHE_TTL_MS = 30 * 60 * 1000;
const LOCK_TTL_MS = 20 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;
const MANSA = {
  provider: "MansaAPI",
  codePrefix: "MANSA",
  keyName: "MANSA_API_KEY",
  quotaCode: "MANSA_DAILY_QUOTA_EXCEEDED",
  endpoint: "https://mansaapi.com/api/v1/markets/exchanges/NSE/stocks?limit=200",
  source: "MansaAPI Nairobi Securities Exchange",
  cacheKey: "mansa_nse_quotes_v1",
  lockKey: "mansa_nse_quotes_lock"
};
const RAPIDAPI = {
  provider: "RapidAPI",
  codePrefix: "RAPIDAPI",
  keyName: "RAPIDAPI_NSE_KEY",
  quotaCode: "RAPIDAPI_QUOTA_EXCEEDED",
  host: "nairobi-stock-exchange-nse.p.rapidapi.com",
  endpoint: "https://nairobi-stock-exchange-nse.p.rapidapi.com/stocks?limit=1000",
  source: "RapidAPI Nairobi Securities Exchange",
  cacheKey: "rapidapi_nse_quotes_v1",
  lockKey: "rapidapi_nse_quotes_lock"
};

const inFlightRefreshes = new Map();

function marketError(message, status, code) {
  return Object.assign(new Error(message), { status, code });
}

function selectedProvider(env) {
  const rapidKey = env && typeof env[RAPIDAPI.keyName] === "string" ? env[RAPIDAPI.keyName].trim() : "";
  return rapidKey ? RAPIDAPI : MANSA;
}

function providerKey(env, provider) {
  return env && typeof env[provider.keyName] === "string" ? env[provider.keyName].trim() : "";
}

function status(env) {
  const provider = selectedProvider(env);
  const available = !!providerKey(env, provider);
  return {
    available,
    provider: provider.provider,
    exchange: EXCHANGE,
    updateCadence: "on opening the dashboard and every 30 minutes while visible",
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    message: available
      ? provider.provider + " NSE snapshots are available; they are not tick-by-tick prices."
      : "Configure RAPIDAPI_NSE_KEY or MANSA_API_KEY as a server-side secret to enable NSE quote refresh."
  };
}

function normalizedTimestamp(value) {
  let timestamp = null;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    timestamp = value < 1e12 ? value * 1000 : value;
  } else if (typeof value === "string" && value.trim()) {
    const text = value.trim();
    if (/^\d{10}(?:\d{3})?$/.test(text)) {
      const numeric = Number(text);
      timestamp = text.length === 10 ? numeric * 1000 : numeric;
    } else {
      timestamp = Date.parse(text);
    }
  }
  if (!Number.isFinite(timestamp) || !Number.isFinite(new Date(timestamp).getTime())) {
    return null;
  }
  return new Date(timestamp).toISOString();
}

function supportedQuoteChange(price, change) {
  if (!Number.isFinite(change) || Math.abs(change) > MAX_SUPPORTED_QUOTE_CHANGE) { return false; }
  const previousClose = price - change;
  return Number.isFinite(previousClose) && previousClose > 0 && previousClose <= MAX_SUPPORTED_QUOTE_PRICE
    && (change === 0 || previousClose !== price);
}

function recoverablePreviousClose(price, previousClose) {
  if (!Number.isFinite(previousClose) || previousClose <= 0 || previousClose > MAX_SUPPORTED_QUOTE_PRICE) { return false; }
  const delta = price - previousClose;
  const reconstructed = price - delta;
  const tolerance = Number.EPSILON * Math.abs(previousClose);
  return Number.isFinite(reconstructed) && Math.abs(reconstructed - previousClose) <= tolerance;
}

function supportedQuoteChangePct(price, changePct) {
  if (!Number.isFinite(changePct) || changePct <= -100) { return false; }
  const previousClose = price / (1 + changePct / 100);
  const change = price - previousClose;
  return recoverablePreviousClose(price, previousClose)
    && Number.isFinite(change) && Math.abs(change) <= MAX_SUPPORTED_QUOTE_CHANGE
    && (changePct === 0 || change !== 0);
}

function providerTimestamp(payload, rows, provider) {
  const metadata = payload.meta && typeof payload.meta === "object" ? payload.meta : {};
  const candidates = [
    payload.updated_at, metadata.updated_at,
    payload.as_of, metadata.as_of,
    payload.lastUpdated, metadata.lastUpdated,
    payload.timestamp, metadata.timestamp,
    payload.last_updated, metadata.last_updated
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null) {
      const timestamp = normalizedTimestamp(candidate);
      if (timestamp) { return timestamp; }
    }
  }
  const rowTimes = rows
    .map((row) => row && typeof row === "object" ? row.updated_at ?? row.as_of ?? row.timestamp : null)
    .filter((value) => value !== undefined && value !== null)
    .map(normalizedTimestamp)
    .filter(Boolean)
    .sort();
  if (rowTimes.length) { return rowTimes.at(-1); }
  throw marketError(provider.provider + " returned no valid quote update timestamp.", 502, provider.codePrefix + "_INVALID_RESPONSE");
}

function normalizeMansaPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.success !== true) {
    throw marketError("MansaAPI returned an unsuccessful or malformed response.", 502, "MANSA_INVALID_RESPONSE");
  }
  if (!Array.isArray(payload.data) || payload.data.length === 0) {
    throw marketError("MansaAPI returned no NSE stock rows.", 502, "MANSA_INVALID_RESPONSE");
  }
  const asOf = providerTimestamp(payload, payload.data, MANSA);
  const quotes = {};
  for (const row of payload.data) {
    if (!row || typeof row !== "object" || Array.isArray(row)
      || typeof row.ticker !== "string" || !row.ticker.trim()
      || typeof row.price !== "number" || !Number.isFinite(row.price) || row.price <= 0 || row.price > MAX_SUPPORTED_QUOTE_PRICE
      || (row.change_pct !== undefined && (typeof row.change_pct !== "number" || !Number.isFinite(row.change_pct)))) {
      throw marketError("MansaAPI returned an NSE stock row that does not match the documented quote fields.", 502, "MANSA_INVALID_RESPONSE");
    }
    const ticker = row.ticker.trim().toUpperCase();
    if (ticker.length > 40 || /[\u0000-\u001f\u007f]/.test(ticker)) {
      throw marketError("MansaAPI returned an invalid NSE ticker.", 502, "MANSA_INVALID_RESPONSE");
    }
    if (Object.prototype.hasOwnProperty.call(quotes, ticker)) {
      throw marketError("MansaAPI returned a duplicate NSE ticker.", 502, "MANSA_INVALID_RESPONSE");
    }
    Object.defineProperty(quotes, ticker, { enumerable: true, configurable: false, writable: false, value: {
      price: row.price,
      ...(row.change_pct === undefined || !supportedQuoteChangePct(row.price, row.change_pct) ? {} : { changePct: row.change_pct }),
      asOf: normalizedTimestamp(row.updated_at ?? row.as_of ?? row.timestamp) || asOf
    } });
  }
  return { asOf, quotes };
}

function normalizeRapidApiPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.success !== true) {
    throw marketError("RapidAPI returned an unsuccessful or malformed response.", 502, "RAPIDAPI_INVALID_RESPONSE");
  }
  if (!Array.isArray(payload.data) || payload.data.length === 0) {
    throw marketError("RapidAPI returned no NSE stock rows.", 502, "RAPIDAPI_INVALID_RESPONSE");
  }
  const asOf = providerTimestamp(payload, payload.data, RAPIDAPI);
  const quotes = {};
  for (const row of payload.data) {
    const price = row && typeof row.price === "string" && row.price.trim()
      ? Number(row.price.trim())
      : row && row.price;
    if (!row || typeof row !== "object" || Array.isArray(row)
      || typeof row.ticker !== "string" || !row.ticker.trim()
      || typeof price !== "number" || !Number.isFinite(price) || price <= 0 || price > MAX_SUPPORTED_QUOTE_PRICE) {
      continue;
    }
    const rawChange = typeof row.change === "string" && row.change.trim() ? Number(row.change.trim()) : row.change;
    const change = Number.isFinite(rawChange) ? rawChange : null;
    const previousClose = change === null ? 0 : price - change;
    const ticker = row.ticker.trim().toUpperCase();
    if (ticker.length > 40 || /[\u0000-\u001f\u007f]/.test(ticker)) {
      throw marketError("RapidAPI returned an invalid NSE ticker.", 502, "RAPIDAPI_INVALID_RESPONSE");
    }
    if (Object.prototype.hasOwnProperty.call(quotes, ticker)) {
      throw marketError("RapidAPI returned a duplicate NSE ticker.", 502, "RAPIDAPI_INVALID_RESPONSE");
    }
    Object.defineProperty(quotes, ticker, { enumerable: true, configurable: false, writable: false, value: {
      price,
      ...(change === null || !supportedQuoteChange(price, change) ? {} : { change }),
      ...(change !== null && supportedQuoteChange(price, change) ? { changePct: change / previousClose * 100 } : {}),
      asOf: normalizedTimestamp(row.updated_at ?? row.as_of ?? row.timestamp) || asOf
    } });
  }
  if (!Object.keys(quotes).length) {
    throw marketError("RapidAPI returned no usable NSE ticker and price pairs.", 502, "RAPIDAPI_INVALID_RESPONSE");
  }
  return { asOf, quotes };
}

function normalizePayload(payload) {
  return normalizeMansaPayload(payload);
}

function validCache(cache, now, provider) {
  return !!cache && typeof cache === "object"
    && Number.isFinite(cache.fetchedAt) && cache.fetchedAt <= now
    && now - cache.fetchedAt < CACHE_TTL_MS
    && (!provider || cache.provider === provider.provider)
    && typeof cache.asOf === "string" && Number.isFinite(Date.parse(cache.asOf))
    && cache.quotes && typeof cache.quotes === "object" && !Array.isArray(cache.quotes)
    && Object.keys(cache.quotes).length > 0
    && Object.entries(cache.quotes).every(([ticker, quote]) => ticker.length <= 40
      && quote && typeof quote === "object"
      && typeof quote.price === "number" && Number.isFinite(quote.price) && quote.price > 0 && quote.price <= MAX_SUPPORTED_QUOTE_PRICE
      && typeof quote.asOf === "string" && Number.isFinite(Date.parse(quote.asOf))
      && (quote.change === undefined || (typeof quote.change === "number" && supportedQuoteChange(quote.price, quote.change)))
      && (quote.changePct === undefined || (typeof quote.changePct === "number" && supportedQuoteChangePct(quote.price, quote.changePct))));
}

async function getNodeCache(options) {
  if (!options.cacheStore) { return null; }
  return options.cacheStore.read();
}

async function getWorkerCache(env) {
  const provider = selectedProvider(env);
  const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = ?").bind(provider.cacheKey).first();
  if (!row) { return null; }
  try { return JSON.parse(row.value); }
  catch (_) { throw marketError("The shared market quote cache is unreadable; stored account snapshots were not changed.", 503, "MARKET_CACHE_INVALID"); }
}

async function readCache(options) {
  return options.env && options.env.DB ? getWorkerCache(options.env) : getNodeCache(options);
}

async function writeCache(options, cache) {
  if (options.env && options.env.DB) {
    const provider = selectedProvider(options.env);
    await options.env.DB.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(provider.cacheKey, JSON.stringify(cache)).run();
    return;
  }
  if (!options.cacheStore) {
    throw marketError("A shared cache directory is required for NSE quotes.", 500, "MARKET_CACHE_UNAVAILABLE");
  }
  await options.cacheStore.write(cache);
}

async function acquireWorkerLock(env, lockToken, now) {
  const provider = selectedProvider(env);
  const lockValue = JSON.stringify({ token: lockToken, expiresAt: now + LOCK_TTL_MS });
  const result = await env.DB.prepare(
    "INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CAST(json_extract(app_meta.value, '$.expiresAt') AS INTEGER) < ?"
  ).bind(provider.lockKey, lockValue, now).run();
  return !!(result && result.meta && result.meta.changes === 1);
}

async function releaseWorkerLock(env, lockToken) {
  const provider = selectedProvider(env);
  const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = ?").bind(provider.lockKey).first();
  if (!row) { return; }
  let lock;
  try { lock = JSON.parse(row.value); } catch (_) { return; }
  if (lock.token === lockToken) {
    await env.DB.prepare("DELETE FROM app_meta WHERE key = ? AND value = ?").bind(provider.lockKey, row.value).run();
  }
}

async function waitForWorkerCache(env, nowFn) {
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const cache = await getWorkerCache(env);
    if (validCache(cache, nowFn(), selectedProvider(env))) { return cache; }
  }
  throw marketError("Another request is refreshing the shared NSE quote cache. Try again shortly.", 503, "MARKET_REFRESH_IN_PROGRESS");
}

async function requestProvider(options) {
  const env = options.env || {};
  const provider = selectedProvider(env);
  const apiKey = providerKey(env, provider);
  if (!apiKey) {
    throw unavailableError(env);
  }
  const fetchImpl = options.fetchImpl || fetch;
  let response;
  try {
    response = await fetchImpl(provider.endpoint, {
      method: "GET",
      headers: provider === RAPIDAPI
        ? { "X-RapidAPI-Key": apiKey, "X-RapidAPI-Host": provider.host, accept: "application/json" }
        : { authorization: "Bearer " + apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (_) {
    throw marketError(provider.provider + " could not be reached. Saved price snapshots were not changed.", 502, provider.codePrefix + "_UPSTREAM_UNAVAILABLE");
  }
  if (!response.ok) {
    if (response.status === 401 || (provider === RAPIDAPI && response.status === 403)) {
      throw marketError(provider.provider + " rejected its server-side key or subscription. Check the secret and plan; saved price snapshots were not changed.", 503, provider.codePrefix + "_KEY_REJECTED");
    }
    if (response.status === 429) {
      throw marketError(provider.provider + "'s request quota was reached. Saved price snapshots were not changed.", 429, provider.quotaCode);
    }
    throw marketError(provider.provider + " returned HTTP " + response.status + ". Saved price snapshots were not changed.", 502, provider.codePrefix + "_UPSTREAM_ERROR");
  }
  let payload;
  try { payload = await response.json(); }
  catch (_) { throw marketError(provider.provider + " returned invalid JSON. Saved price snapshots were not changed.", 502, provider.codePrefix + "_INVALID_RESPONSE"); }
  return provider === RAPIDAPI ? normalizeRapidApiPayload(payload) : normalizeMansaPayload(payload);
}

async function fetchAndCache(options) {
  const nowFn = options.now || Date.now;
  const env = options.env || {};
  const provider = selectedProvider(env);
  let ownsLock = false, lockToken;
  if (env.DB) {
    lockToken = globalThis.crypto.randomUUID();
    ownsLock = await acquireWorkerLock(env, lockToken, nowFn());
    if (!ownsLock) {
      const shared = await waitForWorkerCache(env, nowFn);
      return { ...shared, cacheHit: true };
    }
  }
  try {
    const cache = await readCache(options);
    if (validCache(cache, nowFn(), provider)) { return { ...cache, cacheHit: true }; }
    const snapshot = await requestProvider(options);
    const stored = { provider: provider.provider, fetchedAt: nowFn(), asOf: snapshot.asOf, quotes: snapshot.quotes };
    await writeCache(options, stored);
    return { ...stored, cacheHit: false };
  } finally {
    if (ownsLock) { await releaseWorkerLock(env, lockToken); }
  }
}

async function sharedSnapshot(options) {
  const now = (options.now || Date.now)();
  const cached = await readCache(options);
  if (validCache(cached, now, selectedProvider(options.env || {}))) { return { ...cached, cacheHit: true }; }
  const provider = selectedProvider(options.env || {});
  const scope = (options.env && options.env.DB) || (options.cacheStore && (options.cacheStore.scope || options.cacheStore))
    || (options.env || globalThis);
  let flights = inFlightRefreshes.get(scope);
  if (!flights) {
    flights = new Map();
    inFlightRefreshes.set(scope, flights);
  }
  let inFlight = flights.get(provider.provider);
  if (!inFlight) {
    inFlight = fetchAndCache(options).finally(() => {
      flights.delete(provider.provider);
      if (!flights.size) { inFlightRefreshes.delete(scope); }
    });
    flights.set(provider.provider, inFlight);
  }
  return inFlight;
}

function quoteSnapshot(cache, provider) {
  // Nairobi has a fixed UTC+3 offset. Use the provider's timestamp, even when
  // the scheduler runs on a weekend or the feed repeats an earlier session.
  const date = new Date(Date.parse(cache.asOf) + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    date,
    timestamp: cache.asOf,
    asOf: cache.asOf,
    cachedAt: new Date(cache.fetchedAt).toISOString(),
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    label: provider.provider + " snapshot",
    source: provider.source,
    quotes: cache.quotes
  };
}

function instant(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : -Infinity;
}

function mergeSnapshots(prices, snapshots) {
  if (!prices || !Array.isArray(prices.snapshots)) {
    throw marketError("The account’s stored prices are invalid.", 500, "ACCOUNT_PRICES_INVALID");
  }
  const bySession = new Map();
  for (const snapshot of [...prices.snapshots, ...snapshots]) {
    const key = snapshot.date + "/" + snapshot.source;
    const previous = bySession.get(key);
    const time = instant(snapshot.asOf || snapshot.timestamp);
    const previousTime = instant(previous?.asOf || previous?.timestamp);
    if (!previous || time > previousTime || (time === previousTime && instant(snapshot.cachedAt) >= instant(previous.cachedAt))) {
      bySession.set(key, snapshot);
    }
  }
  return { ...prices, snapshots: [...bySession.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

async function archiveSnapshot(env, snapshot) {
  await env.DB.prepare(`INSERT INTO app_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
    WHERE COALESCE(julianday(json_extract(excluded.value, '$.asOf')), -1) > COALESCE(julianday(json_extract(app_meta.value, '$.asOf')), -1)
       OR (COALESCE(julianday(json_extract(excluded.value, '$.asOf')), -1) = COALESCE(julianday(json_extract(app_meta.value, '$.asOf')), -1)
         AND COALESCE(julianday(json_extract(excluded.value, '$.cachedAt')), -1) > COALESCE(julianday(json_extract(app_meta.value, '$.cachedAt')), -1))`)
    .bind("nse-day/" + snapshot.date, JSON.stringify(snapshot)).run();
}

async function withMarketHistory(env, prices) {
  const rows = await env.DB.prepare("SELECT value FROM app_meta WHERE key GLOB 'nse-day/*' ORDER BY key DESC LIMIT 90").all();
  return mergeSnapshots(prices, rows.results.map((row) => JSON.parse(row.value)));
}

async function captureMarketDay(options) {
  const env = options.env, provider = selectedProvider(env);
  if (!status(env).available) { throw unavailableError(env); }
  const previous = await readCache(options);
  if (previous && validCache(previous, previous.fetchedAt, provider)) {
    await archiveSnapshot(env, quoteSnapshot(previous, provider));
  }
  const cache = await sharedSnapshot(options);
  const snapshot = quoteSnapshot(cache, provider);
  await archiveSnapshot(env, snapshot);
  return refreshReport(cache, snapshot, options);
}

function refreshReport(cache, snapshot, options) {
  return {
      updated: Object.keys(cache.quotes),
      asOf: cache.asOf,
      cachedAt: snapshot.cachedAt,
      cacheHit: !!cache.cacheHit,
      cacheAgeSeconds: Math.max(0, Math.floor(((options.now || Date.now)() - cache.fetchedAt) / 1000))
  };
}

async function refresh(options) {
  options = options || {};
  const env = options.env || {};
  const provider = selectedProvider(env);
  if (!status(env).available) { throw unavailableError(env); }
  if (env.DB) {
    const prices = await readWorkerPrices(env, options.userId);
    const report = await captureMarketDay(options);
    return { prices: await withMarketHistory(env, prices), report };
  }
  if (typeof options.readPrices !== "function" || typeof options.writePrices !== "function") {
    throw marketError("Secure account price storage is required for NSE quotes.", 500, "ACCOUNT_PRICES_UNAVAILABLE");
  }
  const cache = await sharedSnapshot(options);
  let prices;
  try { prices = await options.readPrices(); }
  catch (_) { throw marketError("The account's stored price data could not be read; it was not changed.", 500, "ACCOUNT_PRICES_UNAVAILABLE"); }
  const snapshot = quoteSnapshot(cache, provider);
  const result = { prices: mergeSnapshots(prices, [snapshot]), report: refreshReport(cache, snapshot, options) };
  try { await options.writePrices(result.prices); }
  catch (_) { throw marketError("The account's stored price data could not be saved; its previous snapshot remains available.", 500, "ACCOUNT_PRICES_UNAVAILABLE"); }
  return result;
}

async function readWorkerPrices(env, userId) {
  const row = await env.DB.prepare("SELECT value FROM user_dashboard_data WHERE user_id = ? AND key = ?")
    .bind(userId, "prices").first();
  if (!row) { throw marketError("The account's stored price data is unavailable; it was not changed.", 500, "ACCOUNT_PRICES_UNAVAILABLE"); }
  try { return JSON.parse(row.value); }
  catch (_) { throw marketError("The account's stored price data is invalid; it was not changed.", 500, "ACCOUNT_PRICES_INVALID"); }
}

function unavailableError(env) {
  const provider = selectedProvider(env);
  return marketError("NSE quote refresh is not configured. Add RAPIDAPI_NSE_KEY or MANSA_API_KEY as a server-side secret; saved price snapshots were not changed.", 503, provider === RAPIDAPI ? "RAPIDAPI_KEY_MISSING" : "MANSA_API_KEY_MISSING");
}

module.exports = {
  status,
  refresh,
  unavailableError,
  captureMarketDay,
  withMarketHistory,
  normalizePayload,
  normalizeRapidApiPayload,
  constants: {
    CACHE_TTL_MS,
    ENDPOINT: MANSA.endpoint,
    SOURCE: MANSA.source,
    RAPIDAPI_ENDPOINT: RAPIDAPI.endpoint,
    RAPIDAPI_SOURCE: RAPIDAPI.source,
    RAPIDAPI_HOST: RAPIDAPI.host
  }
};
