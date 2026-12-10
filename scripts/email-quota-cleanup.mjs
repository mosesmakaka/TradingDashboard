const WINDOW_MS = 60 * 60 * 1000;
const BATCH_SIZE = 500;

export async function pruneExpiredEmailLimits(DB, now = Date.now()) {
  const result = await DB.prepare(`DELETE FROM email_send_limits
    WHERE (action, subject_hash) IN (
      SELECT action, subject_hash FROM email_send_limits
      WHERE window_started_at <= ?
      ORDER BY window_started_at
      LIMIT ${BATCH_SIZE}
    )`).bind(now - WINDOW_MS).run();
  return Number(result.meta?.changes || 0);
}
