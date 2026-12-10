/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/0003_order_monitor.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
CREATE TABLE IF NOT EXISTS monitor_rules (
 id TEXT NOT NULL,user_id TEXT NOT NULL,kind TEXT NOT NULL,ticker TEXT NOT NULL,threshold REAL NOT NULL,
 seen TEXT NOT NULL DEFAULT '',value REAL,peak REAL,triggered INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,id));
CREATE TABLE IF NOT EXISTS monitor_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL,rule_id TEXT NOT NULL,
 stamp TEXT NOT NULL,body TEXT NOT NULL,UNIQUE(user_id,rule_id,stamp));
CREATE INDEX IF NOT EXISTS monitor_events_user ON monitor_events(user_id,seq);
CREATE TABLE IF NOT EXISTS monitor_orders (
 user_id TEXT NOT NULL,id TEXT NOT NULL,stamp TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(user_id,id));
CREATE TABLE IF NOT EXISTS monitor_devices (
 token TEXT PRIMARY KEY,user_id TEXT NOT NULL,session_hash TEXT NOT NULL,credential_id TEXT NOT NULL,order_id TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS monitor_devices_user ON monitor_devices(user_id,order_id);
CREATE TABLE IF NOT EXISTS monitor_delivery (
 token TEXT NOT NULL,event_key TEXT NOT NULL,payload TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(token,event_key));
CREATE TRIGGER IF NOT EXISTS monitor_revision BEFORE UPDATE ON monitor_orders
WHEN NEW.body<>OLD.body AND (NEW.stamp<=OLD.stamp OR json_extract(OLD.body,'$.status') IN ('filled','expired','cancelled','rejected')
 OR json_extract(NEW.body,'$.filled')<json_extract(OLD.body,'$.filled')
 OR json_extract(NEW.body,'$.ticker')<>json_extract(OLD.body,'$.ticker')
 OR json_extract(NEW.body,'$.side')<>json_extract(OLD.body,'$.side')
 OR json_extract(NEW.body,'$.quantity')<>json_extract(OLD.body,'$.quantity'))
BEGIN SELECT RAISE(ABORT,'order revision conflict'); END;
CREATE TABLE IF NOT EXISTS monitor_revisions (
 user_id TEXT NOT NULL,id TEXT NOT NULL,stamp TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(user_id,id,stamp));
CREATE TRIGGER IF NOT EXISTS monitor_order_insert AFTER INSERT ON monitor_orders
BEGIN INSERT INTO monitor_revisions VALUES(NEW.user_id,NEW.id,NEW.stamp,NEW.body); END;
CREATE TRIGGER IF NOT EXISTS monitor_order_update AFTER UPDATE ON monitor_orders WHEN OLD.body<>NEW.body
BEGIN INSERT INTO monitor_revisions VALUES(NEW.user_id,NEW.id,NEW.stamp,NEW.body); END;
