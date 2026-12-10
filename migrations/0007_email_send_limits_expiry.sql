CREATE INDEX IF NOT EXISTS email_send_limits_window
  ON email_send_limits(window_started_at);
