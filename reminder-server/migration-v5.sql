ALTER TABLE users ADD COLUMN normalized_name TEXT;
CREATE INDEX IF NOT EXISTS idx_users_normalized_name ON users(normalized_name);
