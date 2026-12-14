CREATE TABLE IF NOT EXISTS calendar_connections (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'google',
  email TEXT,
  calendar_id TEXT,
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  access_expires_at TEXT,
  sync_timezone TEXT NOT NULL DEFAULT 'Asia/Tehran',
  last_sync_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS calendar_event_map (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  google_calendar_id TEXT NOT NULL,
  google_event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, source_kind, source_id)
);

CREATE INDEX IF NOT EXISTS idx_calendar_event_map_user_kind ON calendar_event_map(user_id, source_kind);
