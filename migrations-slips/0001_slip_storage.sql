CREATE TABLE slip_usage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 0 AND 100000000)
);
INSERT INTO slip_usage (id, bytes) VALUES (1, 0);

CREATE TABLE point_slips (
  storage_key TEXT PRIMARY KEY NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  image BLOB NOT NULL CHECK (typeof(image) = 'blob' AND length(image) BETWEEN 1 AND 350000),
  created_at INTEGER NOT NULL,
  attached INTEGER NOT NULL DEFAULT 0 CHECK (attached IN (0, 1)),
  expires_at INTEGER
);
CREATE INDEX point_slips_expiry ON point_slips(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX point_slips_unattached ON point_slips(created_at) WHERE attached = 0;

CREATE TRIGGER point_slips_limit BEFORE INSERT ON point_slips
WHEN (SELECT bytes FROM slip_usage WHERE id = 1) + length(NEW.image) > 100000000
BEGIN
  SELECT RAISE(ABORT, 'slip_storage_full');
END;
CREATE TRIGGER point_slips_added AFTER INSERT ON point_slips BEGIN
  UPDATE slip_usage SET bytes = bytes + length(NEW.image) WHERE id = 1;
END;
CREATE TRIGGER point_slips_removed AFTER DELETE ON point_slips BEGIN
  UPDATE slip_usage SET bytes = bytes - length(OLD.image) WHERE id = 1;
END;
