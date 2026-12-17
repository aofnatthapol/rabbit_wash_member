ALTER TABLE users ADD COLUMN can_earn_points INTEGER NOT NULL DEFAULT 0 CHECK (can_earn_points IN (0, 1));
ALTER TABLE users ADD COLUMN can_redeem_rewards INTEGER NOT NULL DEFAULT 0 CHECK (can_redeem_rewards IN (0, 1));

CREATE TABLE staff_permission_audit (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  staff_id TEXT NOT NULL REFERENCES users(id),
  permission TEXT NOT NULL CHECK (permission IN ('earnPoints', 'redeemRewards')),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL
);
