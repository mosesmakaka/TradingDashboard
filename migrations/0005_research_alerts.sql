CREATE TABLE IF NOT EXISTS monitor_research_subscriptions (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    started_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitor_research_alerts (
    id TEXT PRIMARY KEY,
    triggered_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS monitor_research_alerts_by_time
    ON monitor_research_alerts(triggered_at);
