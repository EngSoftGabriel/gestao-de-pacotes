CREATE TABLE IF NOT EXISTS packages (
  id SERIAL PRIMARY KEY,
  resident_name VARCHAR(160) NOT NULL,
  unit VARCHAR(40) NOT NULL,
  tracking_code VARCHAR(120) NULL,
  carrier VARCHAR(100) NULL,
  received_by VARCHAR(120) NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'delivered')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  delivered_at TIMESTAMPTZ NULL,
  delivered_to_type VARCHAR(32) NULL
    CHECK (delivered_to_type IS NULL OR delivered_to_type IN ('resident', 'visitor_employee')),
  photo_path VARCHAR(255) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_packages_received_at ON packages (received_at);
CREATE INDEX IF NOT EXISTS idx_packages_status ON packages (status);

ALTER TABLE packages
  ADD COLUMN IF NOT EXISTS delivered_to_type VARCHAR(32) NULL;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  login VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'porter'
    CHECK (role IN ('porter', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_invites (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  login VARCHAR(160) NOT NULL UNIQUE,
  role VARCHAR(10) NOT NULL
    CHECK (role IN ('porter', 'admin')),
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
