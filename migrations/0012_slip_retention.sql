ALTER TABLE point_claims ADD COLUMN slip_expiry_synced INTEGER NOT NULL DEFAULT 0 CHECK (slip_expiry_synced IN (0, 1));
CREATE INDEX point_claims_slip_expiry_todo ON point_claims(reviewed_at)
  WHERE reviewed_at IS NOT NULL AND slip_expiry_synced = 0;
