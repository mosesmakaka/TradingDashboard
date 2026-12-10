/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/money.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

// Use the decimal spelling of a stored JSON number. Round once after applying
// the whole-unit multiplier. A negative tie rounds away from zero.
function decimalUnits(value, multiplier = 1, places = 2) {
  if (!Number.isFinite(value) || !Number.isSafeInteger(multiplier)) return null;
  const [decimal, exponent = "0"] = Math.abs(value).toString().split("e");
  const [whole, fraction = ""] = decimal.split(".");
  const power = Number(exponent) - fraction.length + places;
  let units = BigInt(whole + fraction) * BigInt(Math.abs(multiplier));
  if (power >= 0) units *= 10n ** BigInt(power);
  else {
    const divisor = 10n ** BigInt(-power);
    units = (units + divisor / 2n) / divisor;
  }
  const result = Number(units) * (Math.sign(value) * Math.sign(multiplier));
  return Number.isSafeInteger(result) ? result || 0 : null;
}

module.exports = {decimalUnits};
