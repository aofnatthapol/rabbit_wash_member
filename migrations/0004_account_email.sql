CREATE TABLE account_email_challenges (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  credential_updated_at TEXT,
  expires_at INTEGER NOT NULL,
  next_send_at INTEGER NOT NULL,
  send_window_started_at INTEGER NOT NULL,
  send_count INTEGER NOT NULL CHECK (send_count BETWEEN 1 AND 5),
  consumed_by TEXT,
  PRIMARY KEY (user_id, purpose),
  CHECK ((purpose = 'reset') = (credential_updated_at IS NOT NULL))
);
