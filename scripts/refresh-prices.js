#!/usr/bin/env node
"use strict";

const marketData = require("./market-data");

if (require.main === module) {
  marketData.refresh().catch((error) => {
    console.error("Prices were not refreshed: " + error.message);
    process.exitCode = 1;
  });
}

module.exports = { refresh: marketData.refresh, status: marketData.status };
