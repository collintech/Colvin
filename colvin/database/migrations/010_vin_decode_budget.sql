CREATE TABLE IF NOT EXISTS vin_decode_budget (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  attempts INTEGER NOT NULL CHECK (attempts >= 0)
);

INSERT INTO vin_decode_budget (attempts) VALUES (0) ON CONFLICT DO NOTHING;
