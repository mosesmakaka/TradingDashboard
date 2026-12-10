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

// Shared server-side seam for Node and Worker; stay fail-closed until provider access is approved.
const STATUS = Object.freeze({
  available: false,
  provider: null,
  message: "No market-data provider with approved multi-user access is configured."
});

function status() {
  return { ...STATUS };
}

function unavailableError() {
  const error = new Error(STATUS.message + " Stored price snapshots have not been changed.");
  error.status = 503;
  error.code = "MARKET_DATA_UNAVAILABLE";
  return error;
}

async function refresh() {
  throw unavailableError();
}

module.exports = { status, refresh, unavailableError };
