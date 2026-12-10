#!/usr/bin/env node
/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/refresh-prices.js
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
const marketData = require("./market-data");
const { createNodeMarketCache } = require("./node-market-cache");

if (require.main === module) {
  const { loadEnv } = require("../server");
  loadEnv();
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, "..", ".data"));
  const pricesFile = path.join(dataDir, "prices.json");
  marketData.refresh({
    env: process.env,
    userId: "legacy-owner",
    cacheStore: createNodeMarketCache(dataDir),
    readPrices: () => JSON.parse(fs.readFileSync(pricesFile, "utf8")),
    writePrices: (prices) => {
      const temporary = pricesFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
      fs.writeFileSync(temporary, JSON.stringify(prices), { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, pricesFile);
      fs.chmodSync(pricesFile, 0o600);
    }
  }).then((result) => {
    console.log(marketData.status(process.env).provider + " snapshot updated: " + result.report.updated.length + " NSE quotes as of " + result.report.asOf + ".");
  }).catch((error) => {
    console.error("Prices were not refreshed: " + error.message);
    process.exitCode = 1;
  });
}

module.exports = { refresh: marketData.refresh, status: marketData.status };
