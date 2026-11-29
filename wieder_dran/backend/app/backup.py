import csv
import io
import json
import sqlite3
from datetime import date
from pydantic import ValidationError
from fastapi import HTTPException
from .db import connect, migrate, timestamp
from .models import TaskInput, Contract
from .recurrence import Rule
from .service import create_task, replay, get_rule, timeline, merge_contract_categories
from .security import valid_password_hash

TABLES = ['categories', 'members', 'settings', 'credentials', 'tasks', 'recurrence_rules', 'events', 'event_revisions', 'task_states']


def export_data(db):
    return {'format': 'wieder-dran', 'version': 1, 'exported_at': timestamp(),
            'tables': {table: [dict(r) for r in db.execute(f'SELECT * FROM {table} ORDER BY 1')] for table in TABLES}}


def insert_rows(db, table, rows):
    columns = [r['name'] for r in db.execute(f'PRAGMA table_info({table})')]
    if not isinstance(rows, list) or len(rows) > 200000:
        raise ValueError('Zu viele oder ungültige Datensätze.')
    if table == 'tasks':
        rows = [dict(row, contract_json='null') if isinstance(row, dict) and 'contract_json' not in row else row for row in rows]
    for row in rows:
        if not isinstance(row, dict) or set(row) != set(columns):
            raise ValueError(f'Ungültige Spalten in {table}.')
        if any(isinstance(v, (dict, list, bool)) for v in row.values()):
            raise ValueError('Ungültiger Datenwert.')
    if rows:
        db.executemany(f'INSERT INTO {table} ({",".join(columns)}) VALUES ({",".join("?" for _ in columns)})',
                       [[row[c] for c in columns] for row in rows])


def validate_backup(data):
    if not isinstance(data, dict) or data.get('format') != 'wieder-dran' or data.get('version') != 1:
        raise ValueError('Das ist keine unterstützte Wieder-dran-Sicherung.')
    if set(data.get('tables', {})) != set(TABLES):
        raise ValueError('Die Sicherung ist unvollständig.')
    temp = connect(':memory:')
    try:
        migrate(temp)
        for table in reversed(TABLES):
            temp.execute(f'DELETE FROM {table}')
        for table in TABLES:
            insert_rows(temp, table, data['tables'][table])
        merge_contract_categories(temp)
        if [(r['id']) for r in temp.execute('SELECT id FROM members ORDER BY id')] != [1, 2]:
            raise ValueError('Die beiden Haushaltsmitglieder fehlen.')
        for row in temp.execute('SELECT name FROM members UNION ALL SELECT name FROM categories'):
            if not isinstance(row['name'], str) or not row['name'].strip() or len(row['name']) > 80:
                raise ValueError('Ungültiger Name.')
        credentials = temp.execute('SELECT password_hash FROM credentials WHERE id=1').fetchone()
        if not credentials or not valid_password_hash(credentials['password_hash']):
            raise ValueError('Ungültiger Zugangshash.')
        for rule in temp.execute('SELECT * FROM recurrence_rules'):
            Rule.model_validate_json(rule['definition'])
        for row in temp.execute('SELECT * FROM tasks'):
            state = temp.execute('SELECT * FROM task_states WHERE task_id=?', (row['id'],)).fetchone()
            if state is None or row['version'] < 1:
                raise ValueError('Aufgabenzustand fehlt.')
            contract = Contract.model_validate_json(row['contract_json']) if row['contract_json'] != 'null' else None
            if contract:
                rule = get_rule(temp, state['rule_id'])
                if rule.kind != 'once' or rule.anchor != contract.dates()[1]:
                    raise ValueError('Vertragsdaten und Erinnerungsregel stimmen nicht überein.')
            TaskInput(title=row['title'], notes=row['notes'], category_id=row['category_id'], member_id=row['member_id'],
                      priority=row['priority'], lead_days=row['lead_days'], rule=get_rule(temp, state['rule_id']))
            events = timeline(temp, row['id'])
            if not events or events[0]['kind'] != 'created' or events[0]['undone']:
                raise ValueError('Anlageereignis fehlt.')
            for item in events:
                if item['kind'] in ('created', 'rule_change'):
                    for payload in (item['original_payload'], item['payload']):
                        rule_task = temp.execute('SELECT task_id FROM recurrence_rules WHERE id=?', (payload['rule_id'],)).fetchone()
                        if not rule_task or rule_task['task_id'] != row['id']:
                            raise ValueError('Regel gehört nicht zur Aufgabe.')
                        date.fromisoformat(payload['due_date'])
                elif item['kind'] in ('complete', 'skip', 'snooze'):
                    date.fromisoformat(item['payload']['date'])
                for rev in temp.execute('SELECT payload FROM event_revisions WHERE event_id=?', (item['id'],)):
                    payload = json.loads(rev['payload'])
                    if item['kind'] in ('created', 'rule_change') or set(payload) - {'undo', 'date'}:
                        raise ValueError('Ungültige Korrektur.')
                    if 'date' in payload:
                        date.fromisoformat(payload['date'])
            expected = dict(state)
            rebuilt = replay(temp, row['id'])
            if expected != {'task_id': row['id'], **rebuilt}:
                raise ValueError('Journal und Fälligkeit stimmen nicht überein.')
        if temp.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Ungültige Datenbeziehungen.')
        # Normalize through SQLite so restore uses the validated representation.
        return export_data(temp)['tables']
    finally:
        temp.close()


def restore_data(db, tables):
    for table in reversed(TABLES):
        db.execute(f'DELETE FROM {table}')
    for table in TABLES:
        insert_rows(db, table, tables[table])
    db.execute('DELETE FROM sessions')
    db.execute('DELETE FROM login_attempts')


def parse_csv(content: str):
    reader = csv.DictReader(io.StringIO(content.lstrip('\ufeff')), delimiter=';' if ';' in content.splitlines()[0] else ',')
    allowed = {'name','kategorie','person','art','anzahl','einheit','startdatum','faellig','zuletzt_erledigt','notizen','prioritaet','vorlauf'}
    if not reader.fieldnames or 'name' not in reader.fieldnames or set(reader.fieldnames) - allowed:
        raise ValueError('CSV benötigt die Spalte name. Bitte die dokumentierten deutschen Spaltennamen verwenden.')
    parsed = []
    for number, row in enumerate(reader, 2):
        if len(parsed) >= 2000:
            raise ValueError('Maximal 2000 Aufgaben pro Import.')
        try:
            kind = {'erledigung':'completion','kalender':'fixed','einmalig':'once'}[row.get('art') or 'erledigung']
            unit = {'tage':'day','wochen':'week','monate':'month','jahre':'year'}[row.get('einheit') or 'wochen']
            anchor = date.fromisoformat(row.get('startdatum') or row.get('faellig') or '')
            parsed.append((TaskInput(title=row['name'], notes=row.get('notizen') or '',
                priority=row.get('prioritaet') or 'normal', lead_days=int(row.get('vorlauf') or 7),
                rule=Rule(kind=kind, interval=int(row.get('anzahl') or 1), unit=unit, anchor=anchor),
                due_date=row.get('faellig') or None, last_completed=row.get('zuletzt_erledigt') or None),
                (row.get('kategorie') or '').strip(), (row.get('person') or '').strip()))
        except (ValueError, KeyError, ValidationError) as exc:
            raise ValueError(f'CSV-Zeile {number} ist ungültig: {exc}') from exc
    if not parsed:
        raise ValueError('Die CSV enthält keine Aufgaben.')
    return parsed


def import_csv(db, parsed, today):
    ids = []
    for task, category, member in parsed:
        if category:
            if len(category) > 80:
                raise ValueError('Kategoriename ist zu lang.')
            db.execute('INSERT INTO categories(name) VALUES (?) ON CONFLICT(name) DO NOTHING', (category,))
            task.category_id = db.execute('SELECT id FROM categories WHERE name=?', (category,)).fetchone()['id']
        if member:
            found = db.execute('SELECT id FROM members WHERE name=? ORDER BY id', (member,)).fetchone()
            if not found:
                raise ValueError(f'Unbekannte Person: {member}')
            task.member_id = found['id']
        ids.append(create_task(db, task, today))
    return ids
