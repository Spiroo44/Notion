-- One ordered checklist per task. Existing records and accounts stay untouched.
CREATE TABLE task_subtasks (
  task TEXT PRIMARY KEY NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  entries TEXT NOT NULL
);
