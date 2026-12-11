CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
);

CREATE INDEX push_subscriptions_member ON push_subscriptions(member_id);
CREATE INDEX push_subscriptions_session ON push_subscriptions(session_id);

CREATE TABLE push_outbox (
  subscription_id TEXT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  transaction_id INTEGER NOT NULL REFERENCES point_transactions(id),
  created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (subscription_id, transaction_id)
);

CREATE INDEX push_outbox_due ON push_outbox(due_at, transaction_id);

CREATE TRIGGER points_enqueue_push AFTER INSERT ON point_transactions
WHEN NEW.line = 1
BEGIN
  INSERT INTO push_outbox (subscription_id, transaction_id, created_at, due_at)
  SELECT p.id, NEW.id, unixepoch(), unixepoch()
  FROM push_subscriptions p JOIN session s ON s.id = p.session_id
  JOIN users u ON u.id = p.member_id
  WHERE p.member_id = NEW.member_id AND u.active = 1 AND u.role = 'member'
    AND s.userId = p.member_id AND julianday(s.expiresAt) > julianday('now');
END;
