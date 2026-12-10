/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/0006_private_documents.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
-- Private user document layer (Agent 1 backend storage).
-- Additive migration. Zero-billing target: Cloudflare D1 on the free tier plus a free
-- object-store backend (Cloudflare Workers KV free tier or an S3-compatible free provider
-- such as Backblaze B2 or Supabase Storage). No R2, no Vectorize, no paid Workers AI.

-- User-scoped private document registry. Server stores ciphertext only; encryption_key_id
-- is a reference to the client-held key and never holds key material.
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'uploaded',
  encryption_key_id TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, id)
);
CREATE INDEX IF NOT EXISTS documents_user ON documents(user_id);

-- User-scoped private document facts. The name keeps the private_ prefix because the
-- curated investor_documents layer already owns the document_facts table name.
CREATE TABLE IF NOT EXISTS private_document_facts (
  document_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL,
  unit TEXT NOT NULL DEFAULT '',
  denominator TEXT NOT NULL DEFAULT '',
  period_from TEXT NOT NULL DEFAULT '',
  period_to TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unavailable',
  citation TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (document_id, metric, period_from, period_to),
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS private_document_facts_user ON private_document_facts(user_id);

-- Per-user ingestion runs for private documents.
CREATE TABLE IF NOT EXISTS private_ingestion_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  source_key TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS private_ingestion_runs_user ON private_ingestion_runs(user_id);
