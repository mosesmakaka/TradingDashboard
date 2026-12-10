/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/0002_multi_user.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'disabled')),
  created_at TEXT NOT NULL,
  email_verified_at TEXT,
  is_legacy INTEGER NOT NULL DEFAULT 0 CHECK (is_legacy IN (0, 1))
);

INSERT OR IGNORE INTO users (id, email, display_name, status, created_at, email_verified_at, is_legacy)
VALUES ('legacy-owner', NULL, 'Owner', 'active', CURRENT_TIMESTAMP, NULL, 1);

ALTER TABLE credentials ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy-owner';
ALTER TABLE sessions ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy-owner';
ALTER TABLE challenges ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy-owner';
ALTER TABLE invites ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy-owner';

CREATE INDEX IF NOT EXISTS credentials_user ON credentials(user_id);
CREATE INDEX IF NOT EXISTS sessions_user_expiry ON sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS challenges_user_expiry ON challenges(user_id, expires_at);
CREATE INDEX IF NOT EXISTS invites_user_expiry ON invites(user_id, expires_at);

CREATE TABLE IF NOT EXISTS user_dashboard_data (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT OR IGNORE INTO user_dashboard_data (user_id, key, value)
SELECT 'legacy-owner', key, value FROM dashboard_data;

CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'invite', 'recover', 'claim-email', 'enroll', 'recover-enroll')),
  user_id TEXT,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS email_tokens_expiry ON email_tokens(expires_at);

CREATE TABLE IF NOT EXISTS email_send_limits (
  action TEXT NOT NULL,
  subject_hash TEXT NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (action, subject_hash)
);
