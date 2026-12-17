CREATE TABLE laundry_machines (
  number TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('wash', 'dry')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (number, service)
);

CREATE TABLE point_claims (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(user_id),
  machine_number TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('wash', 'dry')),
  used_at TEXT NOT NULL,
  slip_key TEXT NOT NULL UNIQUE,
  slip_digest TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'needs_info')),
  payment_ref TEXT UNIQUE,
  review_note TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (machine_number, service) REFERENCES laundry_machines(number, service),
  CHECK ((status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL AND payment_ref IS NULL)
    OR (status = 'approved' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND payment_ref IS NOT NULL)
    OR (status = 'needs_info' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND review_note IS NOT NULL AND payment_ref IS NULL))
);
CREATE UNIQUE INDEX claims_slip_once ON point_claims(slip_digest) WHERE status IN ('pending', 'approved');
CREATE INDEX claims_member_history ON point_claims(member_id, created_at DESC, id DESC);
CREATE INDEX claims_review_queue ON point_claims(status, created_at, id);

CREATE TRIGGER claims_prevent_duplicate_manual_earn BEFORE INSERT ON point_transactions
WHEN NEW.kind = 'earn' AND EXISTS (SELECT 1 FROM point_claims
  WHERE status = 'approved' AND payment_ref = NEW.service_ref AND NEW.request_key <> ('claim:' || id))
BEGIN
  SELECT RAISE(ABORT, 'claim_payment_already_awarded');
END;

-- A failed ledger insert rolls back the approval as part of the same statement.
CREATE TRIGGER claims_record_approval AFTER UPDATE OF status ON point_claims
WHEN OLD.status = 'pending' AND NEW.status = 'approved'
BEGIN
  INSERT INTO point_transactions (member_id, actor_id, request_key, request_hash, line, kind,
    service, service_ref, delta, balance_after, created_at)
  SELECT NEW.member_id, NEW.reviewed_by, 'claim:' || NEW.id, NEW.id, 1, 'earn',
    NEW.service, NEW.payment_ref, 1, points + 1, NEW.reviewed_at
  FROM members WHERE user_id = NEW.member_id;
END;
