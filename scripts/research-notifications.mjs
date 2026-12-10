/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : scripts/research-notifications.mjs
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
import { configured } from "./order-push.mjs";

const inbox = "https://ziidi-central-intelligence.moseskax.workers.dev/v1/inbox";
const expiry = 24 * 60 * 60 * 1000;

export function normalizeResearchAlerts(value, now) {
  if (!Array.isArray(value?.alerts)) return [];
  const seen = new Set();
  return value.alerts.slice(0, 30).flatMap(alert => {
    if (!alert || typeof alert.id !== "string" || !/^[a-f0-9]{32}$/.test(alert.id) ||
        typeof alert.ticker !== "string" || !/^[A-Z0-9.-]{1,12}$/.test(alert.ticker) ||
        !["deal", "results", "corporate action"].includes(alert.type) ||
        typeof alert.headline !== "string" || !alert.headline.trim() || alert.headline.length > 220 ||
        typeof alert.triggeredAt !== "string" || seen.has(alert.id)) return [];
    const triggered = Date.parse(alert.triggeredAt);
    if (!Number.isFinite(triggered) || triggered > now || triggered <= now - expiry) return [];
    seen.add(alert.id);
    return [{ ...alert, triggeredAt: new Date(triggered).toISOString(), expires: triggered + expiry }];
  });
}

export async function syncResearchAlerts(env, fetcher = fetch, now = Date.now()) {
  if (!configured(env)) return;
  if (!await env.DB.prepare("SELECT 1 FROM monitor_research_subscriptions LIMIT 1").first()) return;
  const response = await fetcher(inbox, { redirect: "error", signal: AbortSignal.timeout(7000) });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("Research alert inbox unavailable");
  }
  const alerts = normalizeResearchAlerts(await response.json(), now);
  if (!alerts.length) return;
  const prior = await env.DB.prepare(`SELECT id FROM monitor_research_alerts
    WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(alerts.map(alert => alert.id))).all();
  const known = new Set(prior.results.map(row => row.id));
  const statements = alerts.filter(alert => !known.has(alert.id)).slice(0, 8).flatMap(alert => {
    const eventKey = "research/" + alert.id;
    const payload = JSON.stringify({
      aps: { alert: { title: "Ziidi research · " + alert.ticker, body: alert.headline }, sound: "default" },
      researchAlert: alert.id, ticker: alert.ticker
    });
    return [
      env.DB.prepare(`INSERT OR IGNORE INTO monitor_delivery(token,event_key,payload,expires)
        SELECT d.token,?,?,? FROM monitor_devices d
        JOIN monitor_research_subscriptions s ON s.user_id=d.user_id
        JOIN users u ON u.id=d.user_id
        JOIN credentials c ON c.id=d.credential_id AND c.user_id=d.user_id
        WHERE d.order_id='' AND u.status='active' AND s.started_at<=?
          AND NOT EXISTS(SELECT 1 FROM monitor_research_alerts WHERE id=?)`)
        .bind(eventKey, payload, alert.expires, alert.triggeredAt, alert.id),
      env.DB.prepare("INSERT OR IGNORE INTO monitor_research_alerts(id,triggered_at) VALUES (?,?)")
        .bind(alert.id, alert.triggeredAt)
    ];
  });
  if (statements.length) await env.DB.batch(statements);
  await env.DB.prepare("DELETE FROM monitor_research_alerts WHERE triggered_at<?")
    .bind(new Date(now - 7 * expiry).toISOString()).run();
}
