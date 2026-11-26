CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE credentials (id INTEGER PRIMARY KEY CHECK(id=1), password_hash TEXT NOT NULL);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires_at REAL NOT NULL);
CREATE TABLE login_attempts (id INTEGER PRIMARY KEY, ip TEXT NOT NULL, attempted_at REAL NOT NULL);
CREATE INDEX login_attempt_time ON login_attempts(attempted_at);
CREATE TABLE tasks (
 id INTEGER PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
 category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
 member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
 priority TEXT NOT NULL CHECK(priority IN ('low','normal','high')),
 lead_days INTEGER NOT NULL CHECK(lead_days BETWEEN 0 AND 365),
 version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE recurrence_rules (
 id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id),
 definition TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX rules_task ON recurrence_rules(task_id);
CREATE TABLE events (
 id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id),
 kind TEXT NOT NULL CHECK(kind IN ('created','complete','skip','snooze','pause','resume','archive','unarchive','rule_change')),
 payload TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX events_task ON events(task_id,id);
CREATE TABLE event_revisions (
 id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id),
 payload TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX revisions_event ON event_revisions(event_id,id);
CREATE TABLE task_states (
 task_id INTEGER PRIMARY KEY REFERENCES tasks(id), rule_id INTEGER NOT NULL REFERENCES recurrence_rules(id),
 scheduled_date TEXT, due_date TEXT, last_completed TEXT,
 completion_count INTEGER NOT NULL DEFAULT 0,
 paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
);
CREATE INDEX states_due ON task_states(due_date);
INSERT INTO members VALUES (1,'Person 1'),(2,'Person 2');
INSERT INTO settings VALUES ('theme','system');
INSERT INTO categories(name) VALUES ('Küche'),('Bad'),('Schlafzimmer'),('Wohnbereich'),('Garten'),('Technik'),('Haus und Wartung'),('Finanzen und Verträge'),('Auto'),('Sonstiges');
