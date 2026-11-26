#!/usr/bin/env python3
"""Konsistente SQLite-Onlinesicherung; im laufenden Container ausführbar."""
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

source = Path(os.environ.get('DATABASE_PATH','/data/wieder-dran.sqlite3'))
target = Path(sys.argv[1]) if len(sys.argv)>1 else source.parent/'backups'/f'wieder-dran-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.sqlite3'
if source.resolve()==target.resolve():
    raise SystemExit('Quelle und Sicherung müssen verschieden sein.')
if not source.is_file():
    raise SystemExit('Quelldatenbank fehlt.')
target.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
fd=os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
os.close(fd)
with sqlite3.connect(f'file:{source}?mode=ro',uri=True) as src, sqlite3.connect(target) as dst:
    src.backup(dst)
    if dst.execute('PRAGMA integrity_check').fetchone()[0]!='ok':
        raise SystemExit('Integritätsprüfung fehlgeschlagen.')
print(target)
