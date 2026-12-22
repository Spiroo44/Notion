-- Store the actual transition on the server, independently of later edits.
ALTER TABLE items ADD COLUMN completedAt INTEGER;
ALTER TABLE personal ADD COLUMN completedAt INTEGER;

-- Existing workspaces have no historical completion date. Give them a full month.
UPDATE items SET completedAt=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE kind='task' AND status='done';
UPDATE personal SET completedAt=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE kind='todo' AND done=1;

CREATE INDEX closed_tasks ON items(completedAt) WHERE completedAt IS NOT NULL;
CREATE INDEX closed_private_tasks ON personal(completedAt) WHERE completedAt IS NOT NULL;

CREATE TRIGGER mark_task_created_closed AFTER INSERT ON items
WHEN NEW.kind='task' AND NEW.status='done'
BEGIN
  UPDATE items SET completedAt=NEW.updated WHERE id=NEW.id;
END;
CREATE TRIGGER track_task_closure AFTER UPDATE OF status ON items
WHEN NEW.kind='task' AND OLD.status<>NEW.status
BEGIN
  UPDATE items SET completedAt=CASE WHEN NEW.status='done' THEN NEW.updated ELSE NULL END WHERE id=NEW.id;
END;
CREATE TRIGGER mark_private_created_closed AFTER INSERT ON personal
WHEN NEW.kind='todo' AND NEW.done=1
BEGIN
  UPDATE personal SET completedAt=NEW.updated WHERE owner=NEW.owner AND id=NEW.id;
END;
CREATE TRIGGER track_private_closure AFTER UPDATE OF done ON personal
WHEN NEW.kind='todo' AND OLD.done<>NEW.done
BEGIN
  UPDATE personal SET completedAt=CASE WHEN NEW.done=1 THEN NEW.updated ELSE NULL END
    WHERE owner=NEW.owner AND id=NEW.id;
END;
