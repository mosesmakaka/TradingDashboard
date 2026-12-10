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
