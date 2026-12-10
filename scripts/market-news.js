/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/market-news.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const FEED_URL = "https://www.businessdailyafrica.com/service/rss/bd/1939132/feed.rss";
const CACHE_KEY = "business_daily_rss_v1";
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_STALE_MS = 24 * 60 * 60 * 1000;
const MAX_FEED_BYTES = 1_500_000;
let pending;

function decodeEntities(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, entity) => {
      const key = entity.toLowerCase();
      if (key === "amp") return "&";
      if (key === "lt") return "<";
      if (key === "gt") return ">";
      if (key === "quot") return '"';
      if (key === "apos") return "'";
      if (key === "nbsp") return " ";
      const code = key.startsWith("#x") ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

function textOnly(value, limit) {
  return decodeEntities(value).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

function field(xml, name) {
  const match = xml.match(new RegExp("<(?:[\\w-]+:)?" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?" + name + "\\s*>", "i"));
  return match ? match[1] : "";
}

function safeArticleLink(value) {
  try {
    const url = new URL(decodeEntities(value).trim());
    if (url.protocol !== "https:" || !(url.hostname === "businessdailyafrica.com" || url.hostname.endsWith(".businessdailyafrica.com"))) return "";
    url.hash = "";
    return url.toString();
  } catch (_) { return ""; }
}

function parseFeed(xml) {
  if (typeof xml !== "string" || !xml.trim() || xml.length > MAX_FEED_BYTES) {
    throw Object.assign(new Error("Business Daily's feed was empty or too large."), { status: 502, code: "NEWS_FEED_INVALID" });
  }
  const matches = xml.match(/<(?:[\w-]+:)?item\b[^>]*>[\s\S]*?<\/(?:[\w-]+:)?item\s*>/gi) || [];
  const items = [];
  for (const item of matches) {
    const title = textOnly(field(item, "title"), 240);
    const link = safeArticleLink(field(item, "link"));
    if (!title || !link) continue;
    const description = textOnly(field(item, "description") || field(item, "encoded"), 480);
    const dateText = textOnly(field(item, "pubDate") || field(item, "published") || field(item, "date"), 120);
    const timestamp = dateText ? Date.parse(dateText) : NaN;
    items.push({
      title,
      excerpt: description,
      url: link,
      publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null
    });
    if (items.length >= 30) break;
  }
  if (!items.length) {
    throw Object.assign(new Error("Business Daily's feed did not contain usable article links."), { status: 502, code: "NEWS_FEED_INVALID" });
  }
  return items;
}

function validCache(value) {
  return !!value && typeof value === "object" && Array.isArray(value.articles)
    && Number.isFinite(value.fetchedAt) && value.articles.every((item) =>
      item && typeof item.title === "string" && typeof item.url === "string");
}

async function readCache(options) {
  if (options.env && options.env.DB) {
    const row = await options.env.DB.prepare("SELECT value FROM app_meta WHERE key = ?").bind(CACHE_KEY).first();
    if (!row) return null;
    try { return JSON.parse(row.value); }
    catch (_) { throw Object.assign(new Error("The cached news feed is unreadable."), { status: 503, code: "NEWS_CACHE_INVALID" }); }
  }
  return options.cacheStore ? options.cacheStore.read() : null;
}

async function writeCache(options, value) {
  if (options.env && options.env.DB) {
    await options.env.DB.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(CACHE_KEY, JSON.stringify(value)).run();
  } else if (options.cacheStore) {
    await options.cacheStore.write(value);
  }
}

async function fetchFeed(options) {
  const fetchImpl = options.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetchImpl(FEED_URL, {
      headers: { accept: "application/rss+xml, application/xml, text/xml;q=0.9" },
      redirect: "follow",
      signal: controller.signal
    });
    if (!response.ok) {
      throw Object.assign(new Error("Business Daily's RSS feed is temporarily unavailable."), { status: 502, code: "NEWS_FEED_UNAVAILABLE" });
    }
    const text = await response.text();
    if (text.length > MAX_FEED_BYTES) {
      throw Object.assign(new Error("Business Daily's feed exceeded the size limit."), { status: 502, code: "NEWS_FEED_INVALID" });
    }
    return parseFeed(text);
  } finally { clearTimeout(timer); }
}

async function getFeed(options) {
  options = options || {};
  const now = typeof options.now === "function" ? options.now() : Date.now();
  const cached = await readCache(options);
  if (validCache(cached) && now - cached.fetchedAt < CACHE_TTL_MS) {
    return { source: "Business Daily Africa", feedUrl: FEED_URL, articles: cached.articles, fetchedAt: new Date(cached.fetchedAt).toISOString(), cacheHit: true, stale: false };
  }
  if (!pending) {
    pending = fetchFeed(options).then(async (articles) => {
      const value = { articles, fetchedAt: now };
      await writeCache(options, value);
      return value;
    }).finally(() => { pending = null; });
  }
  try {
    const value = await pending;
    return { source: "Business Daily Africa", feedUrl: FEED_URL, articles: value.articles, fetchedAt: new Date(value.fetchedAt).toISOString(), cacheHit: false, stale: false };
  } catch (_) {
    if (validCache(cached) && now - cached.fetchedAt < MAX_STALE_MS) {
      return { source: "Business Daily Africa", feedUrl: FEED_URL, articles: cached.articles, fetchedAt: new Date(cached.fetchedAt).toISOString(), cacheHit: true, stale: true };
    }
    return { source: "Business Daily Africa", feedUrl: FEED_URL, articles: [], fetchedAt: null, cacheHit: false, stale: true };
  }
}

module.exports = { getFeed, parseFeed, constants: { FEED_URL, CACHE_TTL_MS, MAX_STALE_MS } };
