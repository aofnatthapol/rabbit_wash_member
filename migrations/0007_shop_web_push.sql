DROP TRIGGER IF EXISTS points_enqueue_push;

CREATE TABLE shop_push_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  topics INTEGER NOT NULL CHECK (topics BETWEEN 1 AND 7)
);

CREATE INDEX shop_push_subscriptions_user ON shop_push_subscriptions(user_id);
CREATE INDEX shop_push_subscriptions_session ON shop_push_subscriptions(session_id);

CREATE TABLE shop_push_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id TEXT NOT NULL REFERENCES shop_push_subscriptions(id) ON DELETE CASCADE,
  topic INTEGER NOT NULL CHECK (topic IN (1, 2, 4)),
  created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX shop_push_outbox_due ON shop_push_outbox(due_at, id);
CREATE INDEX shop_push_outbox_subscription ON shop_push_outbox(subscription_id);

CREATE VIEW active_shop_push_subscriptions AS
SELECT p.* FROM shop_push_subscriptions p JOIN session s ON s.id = p.session_id
JOIN users u ON u.id = p.user_id
WHERE u.role = 'admin' AND u.active = 1 AND s.userId = u.id AND julianday(s.expiresAt) > julianday('now');

CREATE TRIGGER shop_push_member_registered AFTER INSERT ON members
BEGIN
  INSERT INTO shop_push_outbox (subscription_id, topic, created_at, due_at)
  SELECT id, 1, unixepoch(), unixepoch()
  FROM active_shop_push_subscriptions WHERE (topics & 1) != 0;
END;

CREATE TRIGGER shop_push_points_recorded AFTER INSERT ON point_transactions
WHEN NEW.line = 1 AND NEW.kind IN ('earn', 'redeem')
BEGIN
  INSERT INTO shop_push_outbox (subscription_id, topic, created_at, due_at)
  SELECT id, CASE NEW.kind WHEN 'earn' THEN 2 ELSE 4 END, unixepoch(), unixepoch()
  FROM active_shop_push_subscriptions WHERE (topics & CASE NEW.kind WHEN 'earn' THEN 2 ELSE 4 END) != 0;
END;
