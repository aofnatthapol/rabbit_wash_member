CREATE TABLE shop_appointments (
  id TEXT PRIMARY KEY NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  member_code TEXT REFERENCES members(member_code),
  service TEXT NOT NULL,
  handoff TEXT NOT NULL CHECK (handoff IN ('pickup', 'shop')),
  location TEXT NOT NULL,
  pickup_at TEXT NOT NULL,
  return_at TEXT,
  assignee_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'received', 'ready', 'completed', 'cancelled')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES users(id)
);
CREATE INDEX appointments_assignee ON shop_appointments(assignee_id, status, pickup_at);
CREATE INDEX appointments_queue ON shop_appointments(status, pickup_at);

CREATE TABLE shop_appointment_events (
  appointment_id TEXT NOT NULL REFERENCES shop_appointments(id),
  version INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL,
  pickup_at TEXT NOT NULL,
  return_at TEXT,
  assignee_id TEXT REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (appointment_id, version)
);
CREATE TRIGGER shop_appointment_created AFTER INSERT ON shop_appointments BEGIN
  INSERT INTO shop_appointment_events VALUES (NEW.id, NEW.version, NEW.updated_by, NEW.status, NEW.pickup_at, NEW.return_at, NEW.assignee_id, NEW.updated_at);
END;
CREATE TRIGGER shop_appointment_updated AFTER UPDATE ON shop_appointments BEGIN
  INSERT INTO shop_appointment_events VALUES (NEW.id, NEW.version, NEW.updated_by, NEW.status, NEW.pickup_at, NEW.return_at, NEW.assignee_id, NEW.updated_at);
END;
