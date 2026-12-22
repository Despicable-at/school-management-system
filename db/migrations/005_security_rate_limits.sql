-- Shared, privacy-preserving rate-limit counters for serverless API instances.
-- The application stores HMAC digests rather than raw IP addresses or email keys.
CREATE TABLE IF NOT EXISTS api_rate_limit_counters (
  key_hash CHAR(64) NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  reset_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (key_hash, window_start)
);

CREATE INDEX IF NOT EXISTS api_rate_limit_counters_reset_idx
  ON api_rate_limit_counters (reset_at);
