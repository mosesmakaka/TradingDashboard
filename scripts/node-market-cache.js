/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/node-market-cache.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function createNodeMarketCache(directory) {
  const cacheFile = path.join(directory, "market-cache.json");
  return {
    scope: cacheFile,
    read() {
      try { return JSON.parse(fs.readFileSync(cacheFile, "utf8")); }
      catch (error) {
        if (error.code === "ENOENT") { return null; }
        throw Object.assign(new Error("The shared market quote cache is unreadable; stored account snapshots were not changed."), {
          status: 503, code: "MARKET_CACHE_INVALID"
        });
      }
    },
    write(cache) {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const temporary = cacheFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
      fs.writeFileSync(temporary, JSON.stringify(cache), { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, cacheFile);
      fs.chmodSync(cacheFile, 0o600);
    }
  };
}


function createNodeMarketNewsCache(directory) {
  const cacheFile = path.join(directory, "business-daily-feed.json");
  return {
    scope: cacheFile,
    read() {
      try { return JSON.parse(fs.readFileSync(cacheFile, "utf8")); }
      catch (error) {
        if (error.code === "ENOENT") { return null; }
        throw Object.assign(new Error("The cached Business Daily feed is unreadable."), {
          status: 503, code: "NEWS_CACHE_INVALID"
        });
      }
    },
    write(cache) {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const temporary = cacheFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
      fs.writeFileSync(temporary, JSON.stringify(cache), { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, cacheFile);
      fs.chmodSync(cacheFile, 0o600);
    }
  };
}

module.exports = { createNodeMarketCache, createNodeMarketNewsCache };
