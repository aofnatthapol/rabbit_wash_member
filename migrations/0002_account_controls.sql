ALTER TABLE members ADD COLUMN terms_version TEXT;
ALTER TABLE members ADD COLUMN terms_accepted_at TEXT;

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  target_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('admin_bootstrapped', 'account_enabled', 'account_disabled')),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX audit_one_admin_bootstrap ON audit_log(action)
  WHERE action = 'admin_bootstrapped';

CREATE TRIGGER revoke_disabled_account_sessions
AFTER UPDATE OF active ON users
WHEN OLD.active = 1 AND NEW.active = 0
BEGIN
  DELETE FROM session WHERE userId = NEW.id;
END;

CREATE TRIGGER require_active_user_for_new_session
BEFORE INSERT ON session
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.userId AND active = 1)
BEGIN
  SELECT RAISE(ABORT, 'inactive_session_user');
END;
