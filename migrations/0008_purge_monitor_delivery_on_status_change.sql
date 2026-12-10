/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/0008_purge_monitor_delivery_on_status_change.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
CREATE TRIGGER IF NOT EXISTS purge_monitor_delivery_on_status_change
AFTER UPDATE OF status ON users
WHEN OLD.status <> NEW.status AND (OLD.status = 'active' OR NEW.status = 'active')
BEGIN
  DELETE FROM monitor_delivery
  WHERE token IN (
    SELECT token FROM monitor_devices WHERE user_id = NEW.id
  );
END;
