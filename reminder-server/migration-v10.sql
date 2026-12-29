CREATE TABLE IF NOT EXISTS meeting_sessions (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_meeting_sessions_team ON meeting_sessions(team_id, meeting_date DESC);

ALTER TABLE delegated_tasks ADD COLUMN meeting_session_id TEXT;
ALTER TABLE delegated_tasks ADD COLUMN carry_over_count INTEGER NOT NULL DEFAULT 0;
