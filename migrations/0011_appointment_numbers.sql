CREATE TABLE shop_appointment_numbers (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id TEXT NOT NULL UNIQUE REFERENCES shop_appointments(id)
);

INSERT INTO shop_appointment_numbers (appointment_id)
SELECT id FROM shop_appointments ORDER BY created_at, id;

CREATE TRIGGER shop_appointment_number_created AFTER INSERT ON shop_appointments BEGIN
  INSERT INTO shop_appointment_numbers (appointment_id) VALUES (NEW.id);
END;
