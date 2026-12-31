-- SQLite can reuse the highest deleted rowid. A stale browser must never
-- apply an edit or deletion to a new task with the same id and version.
CREATE TABLE task_id_floor (last_deleted INTEGER NOT NULL);
INSERT INTO task_id_floor VALUES (0);
CREATE TRIGGER remember_deleted_task AFTER DELETE ON tasks
BEGIN
    UPDATE task_id_floor SET last_deleted = MAX(last_deleted, OLD.id);
END;
