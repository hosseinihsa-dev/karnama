ALTER TABLE team_members ADD COLUMN is_lead INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS team_projects (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

ALTER TABLE delegated_tasks ADD COLUMN batch_id TEXT;
ALTER TABLE delegated_tasks ADD COLUMN project_id TEXT;
ALTER TABLE delegated_tasks ADD COLUMN project_name TEXT;
ALTER TABLE delegated_tasks ADD COLUMN project_color TEXT;

CREATE INDEX IF NOT EXISTS idx_team_projects_team ON team_projects(team_id);
CREATE INDEX IF NOT EXISTS idx_delegated_tasks_batch ON delegated_tasks(batch_id);
