/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : migrations/pgvector/0001_vector_search.sql
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
-- Additive pgvector schema for Supabase/Neon PostgreSQL.
-- Requires a database administrator to permit CREATE EXTENSION vector.
-- No Cloudflare billing, R2, Vectorize, Workers AI, or private upload default is implied.
-- Match `dimensions` passed to PgVectorAdapter (default 1536) with embedding_vector.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS research_vectors (
    vector_id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    user_id TEXT NULL, -- NULL means public read-only; private rows require exact account match
    source_type TEXT NOT NULL,
    title TEXT NOT NULL,
    published_at TEXT NULL,
    period_from TEXT NULL,
    period_to TEXT NULL,
    currency TEXT NULL,
    unit TEXT NULL,
    denominator TEXT NULL,
    status TEXT NOT NULL CHECK (status IN ('sample', 'missing', 'estimated', 'stale', 'curated')),
    source_url TEXT NULL,
    authority TEXT NULL CHECK (authority IS NULL OR authority IN ('official-primary', 'official-context', 'user-upload')),
    license_status TEXT NOT NULL DEFAULT 'unknown',
    chunk_id TEXT NOT NULL DEFAULT '',
    page INTEGER NULL,
    section_title TEXT NULL,
    content_hash TEXT NOT NULL,
    snippet TEXT NOT NULL DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(1536) NOT NULL,
    ingested_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS research_vectors_public_document_idx
    ON research_vectors (document_id) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS research_vectors_private_account_idx
    ON research_vectors (user_id, document_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS research_vectors_content_hash_idx
    ON research_vectors (document_id, content_hash);
CREATE INDEX IF NOT EXISTS research_vectors_embedding_hnsw_idx
    ON research_vectors USING hnsw (embedding vector_cosine_ops);

-- Public rows are read-only. Private rows, if explicitly added by a separate
-- authorized account-scoped flow, must always be queried with user_id = ?.
-- Search predicate: (user_id IS NULL OR user_id = $caller_user_id).
-- Delete public: document_id = ? AND user_id IS NULL.
-- Delete private: document_id = ? AND user_id = ?.

CREATE TABLE IF NOT EXISTS ingestion_runs (
    run_id TEXT PRIMARY KEY,
    document_id TEXT NULL,
    source_url TEXT NULL,
    source_type TEXT NULL,
    status TEXT NOT NULL CHECK (status IN (
        'success', 'not_modified', 'unchanged', 'skipped_duplicate',
        'needs_ocr_unavailable', 'missing', 'failed'
    )),
    chunks INTEGER NOT NULL DEFAULT 0,
    content_hash TEXT NULL,
    etag TEXT NULL,
    last_modified TEXT NULL,
    error TEXT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS ingestion_runs_document_idx ON ingestion_runs (document_id, finished_at DESC);
