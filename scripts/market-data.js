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
