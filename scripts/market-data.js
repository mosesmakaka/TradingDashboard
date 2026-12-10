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

const PROVIDER = "MansaAPI";
const EXCHANGE = "NSE";
const CACHE_KEY = "mansa_nse_quotes_v1";
const LOCK_KEY = "mansa_nse_quotes_lock";
const CACHE_TTL_MS = 30 * 60 * 1000;
const LOCK_TTL_MS = 20 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;
const ENDPOINT = "https://mansaapi.com/api/v1/markets/exchanges/NSE/stocks?limit=200";
const SOURCE = "MansaAPI Nairobi Securities Exchange";

const inFlightRefreshes = new Map();

function marketError(message, status, code) {
  return Object.assign(new Error(message), { status, code });
}

function status(env) {
  const available = !!(env && typeof env.MANSA_API_KEY === "string" && env.MANSA_API_KEY.trim());
  return {
    available,
    provider: PROVIDER,
    exchange: EXCHANGE,
    updateCadence: "30 minutes during market hours",
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    message: available
      ? "MansaAPI NSE snapshots are available; they are not tick-by-tick prices."
      : "Configure MANSA_API_KEY as a server-side secret to enable MansaAPI NSE quotes."
  };
}

function parseTimestamp(value, label) {
  if (typeof value !== "string" || !value.trim() || !Number.isFinite(Date.parse(value))) {
    throw marketError("MansaAPI returned an invalid " + label + " timestamp.", 502, "MANSA_INVALID_RESPONSE");
  }
  return new Date(value).toISOString();
}

function normalizePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.success !== true) {
    throw marketError("MansaAPI returned an unsuccessful or malformed response.", 502, "MANSA_INVALID_RESPONSE");
  }
  const asOf = parseTimestamp(payload.updated_at, "updated_at");
  if (!Array.isArray(payload.data) || payload.data.length === 0) {
    throw marketError("MansaAPI returned no NSE stock rows.", 502, "MANSA_INVALID_RESPONSE");
  }
  const quotes = {};
  for (const row of payload.data) {
    if (!row || typeof row !== "object" || Array.isArray(row)
      || typeof row.ticker !== "string" || !row.ticker.trim()
      || typeof row.price !== "number" || !Number.isFinite(row.price) || row.price <= 0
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
      ...(row.change_pct === undefined ? {} : { changePct: row.change_pct }),
      asOf
    } });
  }
  return { asOf, quotes };
}

function validCache(cache, now) {
  return !!cache && typeof cache === "object"
    && Number.isFinite(cache.fetchedAt) && cache.fetchedAt <= now
    && now - cache.fetchedAt < CACHE_TTL_MS
    && typeof cache.asOf === "string" && Number.isFinite(Date.parse(cache.asOf))
    && cache.quotes && typeof cache.quotes === "object" && !Array.isArray(cache.quotes)
    && Object.keys(cache.quotes).length > 0
    && Object.entries(cache.quotes).every(([ticker, quote]) => ticker.length <= 40
      && quote && typeof quote === "object"
      && typeof quote.price === "number" && Number.isFinite(quote.price) && quote.price > 0
      && quote.asOf === cache.asOf
      && (quote.changePct === undefined || (typeof quote.changePct === "number" && Number.isFinite(quote.changePct))));
}

async function getNodeCache(options) {
  if (!options.cacheStore) { return null; }
  return options.cacheStore.read();
}

async function getWorkerCache(env) {
  const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = ?").bind(CACHE_KEY).first();
  if (!row) { return null; }
  try { return JSON.parse(row.value); }
  catch (_) { throw marketError("The shared market quote cache is unreadable; stored account snapshots were not changed.", 503, "MARKET_CACHE_INVALID"); }
}

async function readCache(options) {
  return options.env && options.env.DB ? getWorkerCache(options.env) : getNodeCache(options);
}

async function writeCache(options, cache) {
  if (options.env && options.env.DB) {
    await options.env.DB.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(CACHE_KEY, JSON.stringify(cache)).run();
    return;
  }
  if (!options.cacheStore) {
    throw marketError("A shared cache directory is required for MansaAPI quotes.", 500, "MARKET_CACHE_UNAVAILABLE");
  }
  await options.cacheStore.write(cache);
}

async function acquireWorkerLock(env, lockToken, now) {
  const lockValue = JSON.stringify({ token: lockToken, expiresAt: now + LOCK_TTL_MS });
  const result = await env.DB.prepare(
    "INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CAST(json_extract(app_meta.value, '$.expiresAt') AS INTEGER) < ?"
  ).bind(LOCK_KEY, lockValue, now).run();
  return !!(result && result.meta && result.meta.changes === 1);
}

async function releaseWorkerLock(env, lockToken) {
  const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = ?").bind(LOCK_KEY).first();
  if (!row) { return; }
  let lock;
  try { lock = JSON.parse(row.value); } catch (_) { return; }
  if (lock.token === lockToken) {
    await env.DB.prepare("DELETE FROM app_meta WHERE key = ? AND value = ?").bind(LOCK_KEY, row.value).run();
  }
}

async function waitForWorkerCache(env, nowFn) {
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const cache = await getWorkerCache(env);
    if (validCache(cache, nowFn())) { return cache; }
  }
  throw marketError("Another request is refreshing the shared MansaAPI cache. Try again shortly.", 503, "MARKET_REFRESH_IN_PROGRESS");
}

async function requestProvider(options) {
  const env = options.env || {};
  const apiKey = typeof env.MANSA_API_KEY === "string" ? env.MANSA_API_KEY.trim() : "";
  if (!apiKey) {
    throw marketError("MansaAPI is not configured. Add the MANSA_API_KEY server-side secret; saved price snapshots were not changed.", 503, "MANSA_API_KEY_MISSING");
  }
  const fetchImpl = options.fetchImpl || fetch;
  let response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "GET",
      headers: { authorization: "Bearer " + apiKey, accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (_) {
    throw marketError("MansaAPI could not be reached. Saved price snapshots were not changed.", 502, "MANSA_UPSTREAM_UNAVAILABLE");
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw marketError("MansaAPI rejected MANSA_API_KEY. Check the server-side secret; saved price snapshots were not changed.", 503, "MANSA_API_KEY_REJECTED");
    }
    if (response.status === 429) {
      throw marketError("MansaAPI's daily request quota was reached. Saved price snapshots were not changed.", 429, "MANSA_DAILY_QUOTA_EXCEEDED");
    }
    throw marketError("MansaAPI returned HTTP " + response.status + ". Saved price snapshots were not changed.", 502, "MANSA_UPSTREAM_ERROR");
  }
  let payload;
  try { payload = await response.json(); }
  catch (_) { throw marketError("MansaAPI returned invalid JSON. Saved price snapshots were not changed.", 502, "MANSA_INVALID_RESPONSE"); }
  return normalizePayload(payload);
}

async function fetchAndCache(options) {
  const nowFn = options.now || Date.now;
  const env = options.env || {};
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
    if (validCache(cache, nowFn())) { return { ...cache, cacheHit: true }; }
    const snapshot = await requestProvider(options);
    const stored = { fetchedAt: nowFn(), asOf: snapshot.asOf, quotes: snapshot.quotes };
    await writeCache(options, stored);
    return { ...stored, cacheHit: false };
  } finally {
    if (ownsLock) { await releaseWorkerLock(env, lockToken); }
  }
}

async function sharedSnapshot(options) {
  const now = (options.now || Date.now)();
  const cached = await readCache(options);
  if (validCache(cached, now)) { return { ...cached, cacheHit: true }; }
  const scope = (options.env && options.env.DB) || (options.cacheStore && (options.cacheStore.scope || options.cacheStore))
    || (options.env || globalThis);
  let inFlight = inFlightRefreshes.get(scope);
  if (!inFlight) {
    inFlight = fetchAndCache(options).finally(() => { inFlightRefreshes.delete(scope); });
    inFlightRefreshes.set(scope, inFlight);
  }
  return inFlight;
}

function applySnapshot(prices, cache, options) {
  if (!prices || typeof prices !== "object" || !Array.isArray(prices.snapshots)) {
    throw marketError("The account's stored price data is invalid; it was not changed.", 500, "ACCOUNT_PRICES_INVALID");
  }
  const date = cache.asOf.slice(0, 10);
  const snapshot = {
    date,
    timestamp: cache.asOf,
    asOf: cache.asOf,
    cachedAt: new Date(cache.fetchedAt).toISOString(),
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    label: "MansaAPI snapshot",
    source: SOURCE,
    quotes: cache.quotes
  };
  const prior = prices.snapshots.findIndex((item) => item.date === date && item.source === SOURCE);
  if (prior >= 0) { prices.snapshots[prior] = snapshot; }
  else { prices.snapshots.push(snapshot); }
  prices.snapshots.sort((a, b) => a.date.localeCompare(b.date));
  return {
    prices,
    report: {
      updated: Object.keys(cache.quotes),
      asOf: cache.asOf,
      cachedAt: snapshot.cachedAt,
      cacheHit: !!cache.cacheHit,
      cacheAgeSeconds: Math.max(0, Math.floor(((options.now || Date.now)() - cache.fetchedAt) / 1000))
    }
  };
}

async function refresh(options) {
  options = options || {};
  const env = options.env || {};
  if (!status(env).available) {
    throw marketError("MansaAPI is not configured. Add the MANSA_API_KEY server-side secret; saved price snapshots were not changed.", 503, "MANSA_API_KEY_MISSING");
  }
  if (env.DB) {
    const prices = await readWorkerPrices(env, options.userId);
    const cache = await sharedSnapshot(options);
    const result = applySnapshot(prices, cache, options);
    await env.DB.prepare("UPDATE user_dashboard_data SET value = ? WHERE user_id = ? AND key = 'prices'")
      .bind(JSON.stringify(result.prices), options.userId).run();
    return result;
  }
  if (typeof options.readPrices !== "function" || typeof options.writePrices !== "function") {
    throw marketError("Secure account price storage is required for MansaAPI quotes.", 500, "ACCOUNT_PRICES_UNAVAILABLE");
  }
  let prices;
  try { prices = await options.readPrices(); }
  catch (_) { throw marketError("The account's stored price data could not be read; it was not changed.", 500, "ACCOUNT_PRICES_UNAVAILABLE"); }
  const cache = await sharedSnapshot(options);
  const result = applySnapshot(prices, cache, options);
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

function unavailableError() {
  return marketError("MansaAPI is not configured. Add the MANSA_API_KEY server-side secret; saved price snapshots were not changed.", 503, "MANSA_API_KEY_MISSING");
}

module.exports = {
  status,
  refresh,
  unavailableError,
  normalizePayload,
  constants: { CACHE_TTL_MS, ENDPOINT, SOURCE }
};
