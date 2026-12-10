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

const marketData = require("./market-data");

if (require.main === module) {
  marketData.refresh().catch((error) => {
    console.error("Prices were not refreshed: " + error.message);
    process.exitCode = 1;
  });
}

module.exports = { refresh: marketData.refresh, status: marketData.status };
