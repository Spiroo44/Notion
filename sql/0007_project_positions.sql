-- Positions are independent of project edits, task deadlines and creation dates.
CREATE TABLE project_positions (
  project TEXT PRIMARY KEY NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0)
);
