/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/0004_investor_documents.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
CREATE TABLE IF NOT EXISTS document_sources (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  authority TEXT NOT NULL,
  license_status TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investor_documents (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL,
  ticker TEXT NOT NULL DEFAULT '',
  issuer TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  published_at TEXT NOT NULL DEFAULT '',
  period_from TEXT NOT NULL DEFAULT '',
  period_to TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'KES',
  unit TEXT NOT NULL DEFAULT '',
  denominator TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  source_url TEXT NOT NULL,
  body_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (source_key) REFERENCES document_sources(key)
);
CREATE INDEX IF NOT EXISTS investor_documents_ticker ON investor_documents(ticker, published_at);
CREATE INDEX IF NOT EXISTS investor_documents_type ON investor_documents(type, published_at);

CREATE TABLE IF NOT EXISTS document_facts (
  document_id TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  denominator TEXT NOT NULL DEFAULT '',
  period_from TEXT NOT NULL DEFAULT '',
  period_to TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  citation TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (document_id, metric, period_from, period_to),
  FOREIGN KEY (document_id) REFERENCES investor_documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS document_comparisons (
  id TEXT PRIMARY KEY,
  base_id TEXT NOT NULL,
  compare_id TEXT NOT NULL,
  body_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (base_id, compare_id)
);

CREATE TABLE IF NOT EXISTS document_briefings (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  as_of TEXT NOT NULL,
  body_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (scope, as_of)
);
CREATE INDEX IF NOT EXISTS document_briefings_scope ON document_briefings(scope, as_of DESC);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
