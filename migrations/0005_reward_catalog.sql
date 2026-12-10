CREATE TABLE rewards (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  cost INTEGER NOT NULL CHECK (typeof(cost) = 'integer' AND cost BETWEEN 1 AND 1000000),
  service TEXT CHECK (service IN ('wash', 'dry')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (typeof(version) = 'integer' AND version >= 1)
);

INSERT INTO rewards (id, name, description, cost, service)
VALUES ('free-wash-13kg', 'ซักฟรีเครื่อง 13 KG', 'ใช้สิทธิ์ซักฟรี 1 ครั้งที่หน้าร้าน', 10, 'wash');
