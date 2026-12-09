CREATE TABLE point_transactions (
  id INTEGER PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(user_id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  line INTEGER NOT NULL CHECK (line IN (1, 2)),
  kind TEXT NOT NULL CHECK (kind IN ('earn', 'redeem', 'adjust', 'reverse')),
  service TEXT CHECK (service IN ('wash', 'dry')),
  service_ref TEXT,
  reward_name TEXT,
  reward_cost INTEGER,
  reason TEXT,
  reverses_id INTEGER UNIQUE REFERENCES point_transactions(id),
  delta INTEGER NOT NULL CHECK (typeof(delta) = 'integer' AND delta <> 0),
  balance_after INTEGER NOT NULL CHECK (typeof(balance_after) = 'integer' AND balance_after BETWEEN 0 AND 9007199254740991),
  created_at TEXT NOT NULL,
  UNIQUE (request_key, line)
);
CREATE INDEX points_member_history ON point_transactions(member_id, id DESC);
CREATE UNIQUE INDEX points_service_once ON point_transactions(service_ref, service)
  WHERE service_ref IS NOT NULL;

CREATE TRIGGER points_update_balance AFTER INSERT ON point_transactions
BEGIN
  UPDATE members SET points = NEW.balance_after WHERE user_id = NEW.member_id;
END;
CREATE TRIGGER points_check_balance BEFORE INSERT ON point_transactions
WHEN NEW.balance_after <> (SELECT points + NEW.delta FROM members WHERE user_id = NEW.member_id)
BEGIN
  SELECT RAISE(ABORT, 'point_balance_mismatch');
END;
CREATE TRIGGER points_no_update BEFORE UPDATE ON point_transactions
BEGIN
  SELECT RAISE(ABORT, 'point_history_immutable');
END;
CREATE TRIGGER points_no_delete BEFORE DELETE ON point_transactions
BEGIN
  SELECT RAISE(ABORT, 'point_history_immutable');
END;

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  contact TEXT NOT NULL DEFAULT ''
);
INSERT INTO settings (id) VALUES (1);

ALTER TABLE audit_log RENAME TO old_audit_log;
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  target_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN (
    'admin_bootstrapped', 'account_enabled', 'account_disabled', 'staff_created', 'shop_settings_changed'
  )),
  created_at TEXT NOT NULL
);
INSERT INTO audit_log SELECT * FROM old_audit_log;
DROP TABLE old_audit_log;
CREATE UNIQUE INDEX audit_one_admin_bootstrap ON audit_log(action)
  WHERE action = 'admin_bootstrapped';
