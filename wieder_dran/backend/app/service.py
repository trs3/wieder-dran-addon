import json
from datetime import date
from fastapi import HTTPException
from .db import timestamp
from .models import TaskInput, Contract
from .recurrence import Rule, next_due, add_interval


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def event(db, task_id, kind, payload):
    return db.execute('INSERT INTO events(task_id,kind,payload,created_at) VALUES (?,?,?,?)',
                      (task_id, kind, dump(payload), timestamp())).lastrowid


def new_rule(db, task_id, rule):
    return db.execute('INSERT INTO recurrence_rules(task_id,definition,created_at) VALUES (?,?,?)',
                      (task_id, rule.model_dump_json(), timestamp())).lastrowid


def get_rule(db, rule_id):
    row = db.execute('SELECT definition FROM recurrence_rules WHERE id=?', (rule_id,)).fetchone()
    if not row:
        raise ValueError('Regel fehlt.')
    return Rule.model_validate_json(row['definition'])


def timeline(db, task_id):
    rows = db.execute('''SELECT e.*, r.payload AS revision_payload, r.id AS revision_id,
        r.reason AS revision_reason, r.created_at AS revised_at
        FROM events e LEFT JOIN event_revisions r ON r.id=(
          SELECT MAX(id) FROM event_revisions WHERE event_id=e.id)
        WHERE e.task_id=? ORDER BY e.id''', (task_id,)).fetchall()
    result = []
    for row in rows:
        item = dict(row)
        original = json.loads(item['payload'])
        revision = json.loads(item.pop('revision_payload')) if item['revision_payload'] else {}
        item['original_payload'] = original
        item['payload'] = {**original, **revision}
        item['undone'] = bool(revision.get('undo'))
        result.append(item)
    return result


def replay(db, task_id):
    state = {'rule_id': None, 'scheduled_date': None, 'due_date': None, 'last_completed': None,
             'completion_count': 0, 'paused': 0, 'archived': 0}
    for item in timeline(db, task_id):
        if item['undone']:
            continue
        payload, kind = item['payload'], item['kind']
        if kind in ('created', 'rule_change'):
            state.update(rule_id=payload['rule_id'], scheduled_date=payload['due_date'], due_date=payload['due_date'])
        elif kind in ('complete', 'skip'):
            if state['scheduled_date'] is None:
                # A later one-off completion can become redundant after undoing a rule change.
                continue
            actual = date.fromisoformat(payload['date'])
            following = next_due(get_rule(db, state['rule_id']), date.fromisoformat(state['scheduled_date']), actual, kind == 'skip')
            state['scheduled_date'] = state['due_date'] = following.isoformat() if following else None
            if kind == 'complete':
                state['last_completed'] = payload['date']
                state['completion_count'] += 1
        elif kind == 'snooze' and state['scheduled_date'] is not None:
            state['due_date'] = payload['date']
        elif kind in ('pause', 'resume'):
            state['paused'] = int(kind == 'pause')
        elif kind in ('archive', 'unarchive'):
            state['archived'] = int(kind == 'archive')
    if state['rule_id'] is None:
        raise ValueError('Anlageereignis fehlt.')
    db.execute('''INSERT INTO task_states(task_id,rule_id,scheduled_date,due_date,last_completed,completion_count,paused,archived)
       VALUES (:task_id,:rule_id,:scheduled_date,:due_date,:last_completed,:completion_count,:paused,:archived)
       ON CONFLICT(task_id) DO UPDATE SET rule_id=excluded.rule_id,scheduled_date=excluded.scheduled_date,
       due_date=excluded.due_date,last_completed=excluded.last_completed,completion_count=excluded.completion_count,
       paused=excluded.paused,archived=excluded.archived''', {'task_id': task_id, **state})
    return state


def check_version(db, task_id, version):
    task = db.execute('SELECT * FROM tasks WHERE id=?', (task_id,)).fetchone()
    if not task:
        raise HTTPException(404, 'Diese Aufgabe wurde nicht gefunden.')
    if version != task['version']:
        raise HTTPException(409, 'Diese Aufgabe wurde inzwischen geändert. Bitte den aktuellen Stand prüfen und die Aufgabe erneut öffnen.')
    return dict(task)


def bump(db, task_id):
    db.execute('UPDATE tasks SET version=version+1 WHERE id=?', (task_id,))


def validate_relations(db, category_id, member_id):
    for table, value in [('categories', category_id), ('members', member_id)]:
        if value is not None and not db.execute(f'SELECT 1 FROM {table} WHERE id=?', (value,)).fetchone():
            raise HTTPException(422, 'Die gewählte Kategorie oder Person existiert nicht mehr.')


def create_task(db, data: TaskInput, today: date):
    validate_relations(db, data.category_id, data.member_id)
    if data.last_completed and data.last_completed > today:
        raise HTTPException(422, 'Eine Erledigung darf nicht in der Zukunft liegen.')
    if data.contract:
        if data.last_completed:
            raise HTTPException(422, 'Einen neuen Vertrag ohne übernommene Erledigung anlegen.')
        data = contract_input(data, initial=True)
    if data.category_id is None:
        suggestion = suggest_category(db, data.title)
        data = data.model_copy(update={'category_id': suggestion})
    task_id = db.execute('''INSERT INTO tasks(id,title,notes,category_id,member_id,priority,lead_days,created_at)
          SELECT MAX(last_deleted, COALESCE((SELECT MAX(id) FROM tasks), 0)) + 1,
                 ?,?,?,?,?,?,? FROM task_id_floor''', (data.title, data.notes, data.category_id, data.member_id,
                                    data.priority, data.lead_days, timestamp())).lastrowid
    db.execute('UPDATE tasks SET contract_json=? WHERE id=?', (data.contract.model_dump_json() if data.contract else 'null', task_id))
    rule_id = new_rule(db, task_id, data.rule)
    initial = data.due_date or data.rule.initial()
    event(db, task_id, 'created', {'rule_id': rule_id, 'due_date': initial.isoformat()})
    if data.last_completed:
        event(db, task_id, 'complete', {'date': data.last_completed.isoformat(), 'member_id': data.member_id, 'initial': True})
        replay(db, task_id)
        if data.due_date and data.rule.kind != 'once':
            event(db, task_id, 'snooze', {'date': data.due_date.isoformat()})
    replay(db, task_id)
    return task_id


def contract_input(data, initial=False):
    if not data.contract:
        return data
    _, reminder = data.contract.dates()
    return data.model_copy(update={
        'rule': Rule(kind='once', interval=1, unit='day', anchor=reminder),
        'lead_days': 0,
        'due_date': reminder if initial else data.due_date,
    })


def update_task(db, task_id, data):
    previous = check_version(db, task_id, data.version)
    if 'contract' not in data.model_fields_set:
        data = data.model_copy(update={'contract': Contract.model_validate_json(previous['contract_json']) if previous['contract_json'] != 'null' else None})
    if data.contract:
        old = Contract.model_validate_json(previous['contract_json']) if previous['contract_json'] != 'null' else None
        data = contract_input(data, initial=not old or old.dates()[1] != data.contract.dates()[1])
    validate_relations(db, data.category_id, data.member_id)
    state = db.execute('SELECT * FROM task_states WHERE task_id=?', (task_id,)).fetchone()
    current = get_rule(db, state['rule_id'])
    if current != data.rule or (data.due_date and data.due_date.isoformat() != state['due_date']):
        rule_id = new_rule(db, task_id, data.rule)
        due = data.due_date or (add_interval(date.fromisoformat(state['last_completed']), data.rule.interval, data.rule.unit)
                               if data.rule.kind == 'completion' and state['last_completed'] else data.rule.initial())
        event(db, task_id, 'rule_change', {'rule_id': rule_id, 'due_date': due.isoformat()})
        replay(db, task_id)
    db.execute('''UPDATE tasks SET title=?,notes=?,category_id=?,member_id=?,priority=?,lead_days=?,version=version+1
            WHERE id=?''', (data.title, data.notes, data.category_id, data.member_id, data.priority, data.lead_days, task_id))
    db.execute('UPDATE tasks SET contract_json=? WHERE id=?', (data.contract.model_dump_json() if data.contract else 'null', task_id))


COMPLETED_ON = '''EXISTS (SELECT 1 FROM events e LEFT JOIN event_revisions rev ON rev.id=(
    SELECT MAX(id) FROM event_revisions WHERE event_id=e.id)
    WHERE e.task_id=t.id AND e.kind='complete' AND e.id != :exclude_event
    AND NOT COALESCE(json_extract(rev.payload,'$.undo'),0)
    AND COALESCE(json_extract(rev.payload,'$.date'),json_extract(e.payload,'$.date'))=:today)'''


def completed_on(db, task_id, day, exclude_event=-1):
    return bool(db.execute('SELECT ' + COMPLETED_ON + ' FROM tasks t WHERE t.id=:task_id',
                           {'task_id': task_id, 'today': day.isoformat(),
                            'exclude_event': exclude_event}).fetchone()[0])


TASK_QUERY = 'SELECT ' + COMPLETED_ON + ''' AS completed_today,
     t.*,s.rule_id,s.scheduled_date,s.due_date,s.last_completed,s.completion_count,s.paused,s.archived,
     r.definition AS rule_json, c.name AS category_name,m.name AS member_name
     FROM tasks t JOIN task_states s ON s.task_id=t.id JOIN recurrence_rules r ON r.id=s.rule_id
     LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN members m ON m.id=t.member_id'''


def serialize(row, today):
    task = dict(row)
    raw_contract = task.pop('contract_json')
    contract = Contract.model_validate_json(raw_contract) if raw_contract != 'null' else None
    task['contract'] = contract.model_dump(mode='json') if contract else None
    task['contract_deadline'] = contract.dates()[0].isoformat() if contract else None
    task['contract_reminder_date'] = contract.dates()[1].isoformat() if contract else None
    task['rule'] = json.loads(task.pop('rule_json'))
    task['paused'] = bool(task['paused'])
    task['archived'] = bool(task['archived'])
    task['completed_today'] = bool(task['completed_today'])
    due = date.fromisoformat(task['due_date']) if task['due_date'] else None
    delta = (due - today).days if due else None
    task['days_until'] = delta
    task['status'] = ('archived' if task['archived'] else 'paused' if task['paused'] else 'completed' if due is None
                      else 'overdue' if delta < 0 else 'today' if delta == 0
                      else 'upcoming' if delta <= task['lead_days'] else 'later')
    return task


def task_detail(db, task_id, today):
    row = db.execute(TASK_QUERY + ' WHERE t.id=:task_id',
                     {'task_id': task_id, 'today': today.isoformat(), 'exclude_event': -1}).fetchone()
    if not row:
        raise HTTPException(404, 'Aufgabe nicht gefunden.')
    task = serialize(row, today)
    task['events'] = list(reversed(timeline(db, task_id)))
    for item in task['events']:
        item['revisions'] = [dict(r) | {'payload': json.loads(r['payload'])} for r in db.execute(
            'SELECT * FROM event_revisions WHERE event_id=? ORDER BY id', (item['id'],))]
    return task


def suggest_category(db, title):
    keywords = {
      'Küche': ['kaffee', 'brühgruppe', 'kühlschrank', 'spül', 'backofen', 'küche'],
      'Bad': ['bad', 'dusche', 'toilette', 'wc', 'abfluss'],
      'Schlafzimmer': ['bett', 'matratze'], 'Garten': ['rasen', 'garten', 'hecke'],
      'Finanzen und Verträge': ['tarif', 'vertrag', 'verträge', 'versicherung', 'strom', 'gasvertrag', 'streaming', 'abo', 'finanzen', 'steuer'],
      'Haus und Wartung': ['heizung', 'rauchmelder', 'wartung', 'fenster'],
      'Auto': ['auto', 'reifen', 'tüv'],
    }
    title = title.casefold()
    for name, words in keywords.items():
        if any(word in title for word in words):
            row = db.execute('SELECT id FROM categories WHERE name=?', (name,)).fetchone()
            return row['id'] if row else None
    return None


def merge_contract_categories(db):
    """Normalize older JSON backups just as migration 005 does for SQLite."""
    old = db.execute("SELECT id FROM categories WHERE name='Verträge'").fetchone()
    if not old:
        return
    db.execute("INSERT INTO categories(name) VALUES ('Finanzen und Verträge') ON CONFLICT(name) DO NOTHING")
    target = db.execute("SELECT id FROM categories WHERE name='Finanzen und Verträge'").fetchone()['id']
    db.execute('UPDATE tasks SET category_id=?,version=version+1 WHERE category_id=?', (target, old['id']))
    db.execute('DELETE FROM categories WHERE id=?', (old['id'],))
