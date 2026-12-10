/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/monitor-delivery-cleanup.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
const BATCH_SIZE = 500;

export async function pruneExpiredMonitorDeliveries(DB, now = Date.now()) {
  const result = await DB.prepare(`DELETE FROM monitor_delivery
    WHERE (token, event_key) IN (
      SELECT token, event_key FROM monitor_delivery
      WHERE expires <= ?
      ORDER BY expires
      LIMIT ${BATCH_SIZE}
    )`).bind(now).run();
  return Number(result.meta?.changes || 0);
}
