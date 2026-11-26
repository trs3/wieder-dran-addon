import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from datetime import datetime, timezone


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def connect(path):
    db = sqlite3.connect(str(path), timeout=15, isolation_level=None, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA busy_timeout=15000')
    db.execute('PRAGMA synchronous=FULL')
    return db


def migrate(db):
    db.execute('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
    for path in sorted((Path(__file__).parent / 'migrations').glob('*.sql')):
        if not db.execute('SELECT 1 FROM schema_migrations WHERE version=?', (path.stem,)).fetchone():
            # executescript commits any pending transaction; BEGIN is part of the script.
            db.executescript('BEGIN IMMEDIATE;\n' + path.read_text() + '\n')
            db.execute('INSERT INTO schema_migrations VALUES (?,?)', (path.stem, timestamp()))
            db.commit()


def initialize(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = connect(path)
    try:
        db.execute('PRAGMA journal_mode=WAL')
        migrate(db)
    finally:
        db.close()
    os.chmod(path, 0o600)


@contextmanager
def transaction(db):
    db.execute('BEGIN IMMEDIATE')
    try:
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
