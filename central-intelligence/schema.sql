CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS logo_assets (
    ticker TEXT PRIMARY KEY,
    png_base64 TEXT NOT NULL,
    sha256 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS research_days (
    day TEXT PRIMARY KEY,
    checked_at TEXT NOT NULL,
    summary TEXT NOT NULL
);
