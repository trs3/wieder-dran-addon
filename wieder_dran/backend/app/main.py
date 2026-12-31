import json
import os
import sqlite3
import time
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlparse
from zoneinfo import ZoneInfo
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from starlette.middleware.gzip import GZipMiddleware
from starlette.concurrency import run_in_threadpool
from . import backup, security, service
from .db import connect, initialize, transaction, timestamp
from .models import Action, CategoryInput, Login, PasswordChange, Revision, SettingsInput, TaskInput
from .recurrence import Rule, forecast, today, next_due


class BodyTooLarge(HTTPException):
    def __init__(self):
        super().__init__(413, 'Die Datei ist zu groß.')


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        limit = 20 * 1024 * 1024 if scope.get('path') == '/api/backup/import' else 2 * 1024 * 1024
        size = 0

        async def limited_receive():
            nonlocal size
            message = await receive()
            size += len(message.get('body', b''))
            if size > limit:
                raise BodyTooLarge()
            return message
        try:
            await self.app(scope, limited_receive, send)
        except BodyTooLarge:
            await JSONResponse({'detail': 'Die Datei ist zu groß.'}, status_code=413)(scope, receive, send)


def create_app(db_path=None, password=None, secure_cookie=None, origin=None):
    path = str(db_path or os.getenv('DATABASE_PATH', '/data/wieder-dran.sqlite3'))
    timezone = os.getenv('APP_TIMEZONE', 'Europe/Berlin')
    ZoneInfo(timezone)
    configured_origin = (origin or os.getenv('APP_ORIGIN', 'http://localhost:3001')).rstrip('/')
    parsed_origin = urlparse(configured_origin)
    if parsed_origin.scheme not in ('https','http') or not parsed_origin.netloc or parsed_origin.path:
        raise RuntimeError('APP_ORIGIN muss ein Ursprung ohne Pfad sein, z. B. https://aufgaben.example.de')
    secure = secure_cookie if secure_cookie is not None else os.getenv('COOKIE_SECURE', 'true').lower() == 'true'

    @asynccontextmanager
    async def lifespan(app):
        initialize(path)
        db = connect(path)
        try:
            with transaction(db):
                if not db.execute('SELECT 1 FROM credentials WHERE id=1').fetchone():
                    secret = password or os.getenv('APP_PASSWORD', '')
                    if len(secret) < 12 or secret in ('BITTE-EIN-SICHERES-PASSWORT-SETZEN', 'change-me-please'):
                        raise RuntimeError('Beim ersten Start APP_PASSWORD mit mindestens 12 Zeichen setzen. Siehe .env.example.')
                    db.execute('INSERT INTO credentials VALUES (1,?)', (security.hash_password(secret),))
        finally:
            db.close()
        yield

    app = FastAPI(title='Wieder dran!', version='1.1.3', lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.state.db_path = path
    app.state.origin = configured_origin
    app.state.today = lambda: today(timezone)
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(BodyLimit)

    @app.middleware('http')
    async def headers(request, call_next):
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Referrer-Policy'] = 'same-origin'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        elif request.url.path in ('/', '/sw.js', '/manifest.webmanifest'):
            response.headers['Cache-Control'] = 'no-cache'
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        return JSONResponse({'detail': 'Bitte die Eingaben prüfen: Name, Datumswerte und Wiederholungsintervall müssen gültig sein.'}, status_code=422)

    @app.exception_handler(sqlite3.IntegrityError)
    async def integrity_error(request, exc):
        return JSONResponse({'detail': 'Der Eintrag existiert bereits oder verweist auf geänderte Daten.'}, status_code=409)

    @app.exception_handler(OverflowError)
    async def range_error(request, exc):
        return JSONResponse({'detail': 'Das Datum liegt außerhalb des unterstützten Kalenderbereichs.'}, status_code=422)

    def get_db():
        db = connect(path)
        try:
            yield db
        finally:
            db.close()

    DB = Annotated[sqlite3.Connection, Depends(get_db)]

    def require_session(request: Request, db: DB):
        return security.authenticated(request, db)

    Session = Annotated[sqlite3.Row, Depends(require_session)]

    @app.get('/api/health')
    def health(db: DB):
        db.execute('SELECT 1').fetchone()
        return {'status': 'ok'}

    @app.get('/api/auth')
    def auth(session: Session):
        return {'authenticated': True, 'csrf': session['csrf']}

    @app.post('/api/login')
    def login(data: Login, request: Request, response: Response, db: DB):
        security.check_origin(request)
        ip = request.client.host if request.client else 'unknown'
        with transaction(db):
            now = time.time()
            db.execute('DELETE FROM login_attempts WHERE attempted_at<?', (now - 900,))
            attempts = db.execute('SELECT COUNT(*) FROM login_attempts WHERE attempted_at>?', (now - 60,)).fetchone()[0]
            if attempts >= 10:
                raise HTTPException(429, 'Zu viele Anmeldeversuche. Bitte eine Minute warten.')
            db.execute('INSERT INTO login_attempts(ip,attempted_at) VALUES (?,?)', (ip, now))
            stored = db.execute('SELECT password_hash FROM credentials WHERE id=1').fetchone()
            correct = stored and security.verify_password(data.password, stored['password_hash'])
            if correct:
                token, csrf = security.new_session(db)
        if not correct:
            raise HTTPException(401, 'Das Passwort stimmt nicht.')
        response.set_cookie(security.COOKIE, token, max_age=30*86400, httponly=True, secure=secure, samesite='strict', path='/')
        return {'csrf': csrf}

    @app.post('/api/logout')
    def logout(request: Request, response: Response, session: Session, db: DB):
        db.execute('DELETE FROM sessions WHERE token_hash=?', (session['token_hash'],))
        response.delete_cookie(security.COOKIE, path='/', secure=secure, httponly=True, samesite='strict')
        return {'ok': True}

    @app.post('/api/password')
    def change_password(data: PasswordChange, response: Response, session: Session, db: DB):
        with transaction(db):
            old = db.execute('SELECT password_hash FROM credentials WHERE id=1').fetchone()['password_hash']
            if not security.verify_password(data.current_password, old):
                raise HTTPException(400, 'Das bisherige Passwort stimmt nicht.')
            db.execute('UPDATE credentials SET password_hash=? WHERE id=1', (security.hash_password(data.new_password),))
            db.execute('DELETE FROM sessions')
        response.delete_cookie(security.COOKIE, path='/')
        return {'ok': True}

    @app.get('/api/snapshot')
    def snapshot(session: Session, db: DB):
        # A read transaction gives tasks, categories and members one consistent snapshot.
        db.execute('BEGIN')
        current = app.state.today()
        tasks = [service.serialize(r, current) for r in db.execute(service.TASK_QUERY + ' ORDER BY s.due_date,t.id',
                 {'today': current.isoformat(), 'exclude_event': -1})]
        result = {'today': current.isoformat(), 'timezone': timezone, 'tasks': tasks,
                  'categories': [dict(r) for r in db.execute('SELECT * FROM categories ORDER BY name')],
                  'members': [dict(r) for r in db.execute('SELECT * FROM members ORDER BY id')],
                  'settings': {r['key']: r['value'] for r in db.execute('SELECT * FROM settings')}}
        db.commit()
        return result

    @app.get('/api/category-suggestion')
    def category_suggestion(title: str, session: Session, db: DB):
        return {'category_id': service.suggest_category(db, title[:200])}

    @app.post('/api/recurrence/preview')
    def recurrence_preview(data: TaskInput, session: Session):
        if data.contract:
            deadline, reminder = data.contract.dates()
            return {'due_date': reminder.isoformat(), 'contract_deadline': deadline.isoformat(),
                    **({'minimum_term_end': data.contract.end_date.isoformat()} if data.contract.start_date else {})}
        if data.last_completed and data.last_completed > app.state.today():
            raise HTTPException(422, 'Erledigungen dürfen nicht in der Zukunft liegen.')
        due = None if data.last_completed and data.rule.kind == 'once' else data.due_date or (next_due(data.rule, data.rule.initial(), data.last_completed)
                               if data.last_completed else data.rule.initial())
        return {'due_date': due.isoformat() if due else None}

    @app.post('/api/tasks', status_code=201)
    def add_task(data: TaskInput, session: Session, db: DB):
        with transaction(db):
            task_id = service.create_task(db, data, app.state.today())
            return service.task_detail(db, task_id, app.state.today())

    @app.get('/api/tasks/{task_id}')
    def get_task(task_id: int, session: Session, db: DB):
        db.execute('BEGIN')
        result = service.task_detail(db, task_id, app.state.today())
        db.commit()
        return result

    @app.put('/api/tasks/{task_id}')
    def edit_task(task_id: int, data: TaskInput, session: Session, db: DB):
        with transaction(db):
            service.update_task(db, task_id, data)
            return service.task_detail(db, task_id, app.state.today())

    @app.delete('/api/tasks/{task_id}')
    def delete_task(task_id: int, version: int, session: Session, db: DB):
        with transaction(db):
            service.check_version(db, task_id, version)
            db.execute('DELETE FROM event_revisions WHERE event_id IN (SELECT id FROM events WHERE task_id=?)',
                       (task_id,))
            db.execute('DELETE FROM events WHERE task_id=?', (task_id,))
            db.execute('DELETE FROM task_states WHERE task_id=?', (task_id,))
            db.execute('DELETE FROM recurrence_rules WHERE task_id=?', (task_id,))
            db.execute('DELETE FROM tasks WHERE id=?', (task_id,))
        return {'deleted': task_id}

    @app.post('/api/tasks/{task_id}/actions')
    def act(task_id: int, data: Action, session: Session, db: DB):
        with transaction(db):
            service.check_version(db, task_id, data.version)
            state = db.execute('SELECT * FROM task_states WHERE task_id=?', (task_id,)).fetchone()
            action = data.action
            if action in ('complete','skip','snooze') and (state['paused'] or state['archived'] or not state['due_date']):
                raise HTTPException(409, 'Die Aufgabe ist pausiert, archiviert oder bereits abgeschlossen.')
            if action == 'pause' and state['paused'] or action == 'resume' and not state['paused']:
                raise HTTPException(409, 'Der Pausenstatus hat sich bereits geändert.')
            if action == 'archive' and state['archived'] or action == 'unarchive' and not state['archived']:
                raise HTTPException(409, 'Der Archivstatus hat sich bereits geändert.')
            actual = data.date or app.state.today()
            if action in ('complete', 'skip') and actual > app.state.today():
                raise HTTPException(422, 'Erledigungen dürfen nicht in der Zukunft liegen.')
            if action == 'complete' and service.completed_on(db, task_id, actual):
                raise HTTPException(409, 'Diese Aufgabe wurde an diesem Tag bereits erledigt.')
            if action == 'snooze' and (not data.date or data.date <= app.state.today()):
                raise HTTPException(422, 'Zum Verschieben bitte ein zukünftiges Datum wählen.')
            service.validate_relations(db, None, data.member_id)
            event_id = service.event(db, task_id, action, {'date': actual.isoformat(), 'member_id': data.member_id})
            service.replay(db, task_id)
            service.bump(db, task_id)
            return {'task': service.task_detail(db, task_id, app.state.today()), 'event_id': event_id}

    @app.post('/api/tasks/{task_id}/events/{event_id}/revisions')
    def revise(task_id: int, event_id: int, data: Revision, session: Session, db: DB):
        with transaction(db):
            service.check_version(db, task_id, data.version)
            previous = next((e for e in service.timeline(db, task_id) if e['id'] == event_id), None)
            if not previous:
                raise HTTPException(404, 'Eintrag nicht gefunden.')
            if previous['kind'] in ('created','rule_change'):
                raise HTTPException(422, 'Regeln bitte über „Bearbeiten“ ändern.')
            if data.date and previous['kind'] not in ('complete','skip','snooze'):
                raise HTTPException(422, 'Dieser Eintrag hat kein korrigierbares Datum.')
            if data.date and previous['kind'] in ('complete', 'skip') and data.date > app.state.today():
                raise HTTPException(422, 'Eine Erledigung darf nicht in der Zukunft liegen.')
            if previous['kind'] == 'complete' and not data.undo and service.completed_on(
                    db, task_id, data.date or date.fromisoformat(previous['payload']['date']), event_id):
                raise HTTPException(409, 'Diese Aufgabe wurde an diesem Tag bereits erledigt.')
            payload = {'undo': data.undo}
            if 'date' in previous['payload']:
                payload['date'] = (data.date.isoformat() if data.date else previous['payload']['date'])
            db.execute('INSERT INTO event_revisions(event_id,payload,reason,created_at) VALUES (?,?,?,?)',
                       (event_id, service.dump(payload), data.reason, timestamp()))
            service.replay(db, task_id)
            service.bump(db, task_id)
            return service.task_detail(db, task_id, app.state.today())

    @app.get('/api/plan')
    def plan(start: date, end: date, session: Session, db: DB):
        if (end-start).days < 0 or (end-start).days > 93:
            raise HTTPException(422, 'Bitte maximal 93 Tage auswählen.')
        if start < app.state.today() - timedelta(days=1830) or end > app.state.today() + timedelta(days=1830):
            raise HTTPException(422, 'Die Vorschau ist auf fünf Jahre vor und nach heute begrenzt.')
        items = []
        for row in db.execute(service.TASK_QUERY + ' WHERE s.paused=0 AND s.archived=0 AND s.due_date IS NOT NULL',
                              {'today': app.state.today().isoformat(), 'exclude_event': -1}):
            task = service.serialize(row, app.state.today())
            rule = Rule.model_validate(task['rule'])
            for due, projected in forecast(rule, date.fromisoformat(task['scheduled_date']), date.fromisoformat(task['due_date']), end, limit=4000, reference=app.state.today()):
                if start <= due <= end:
                    items.append({'task_id': task['id'], 'title': task['title'], 'date': due.isoformat(),
                                  'projected': projected, 'category_name': task['category_name'], 'member_id': task['member_id'],
                                  'priority': task['priority']})
        return sorted(items, key=lambda x: (x['date'], x['task_id']))

    @app.get('/api/history')
    def history(session: Session, db: DB, limit: int = 100, offset: int = 0, kind: Literal['all', 'complete'] = 'all'):
        if not 1 <= limit <= 500 or offset < 0:
            raise HTTPException(422, 'Ungültige Seitengröße.')
        rows = db.execute('''SELECT e.*,t.title,t.version,r.payload AS revision_payload,r.id AS revision_id
             FROM events e JOIN tasks t ON t.id=e.task_id LEFT JOIN event_revisions r ON r.id=(
               SELECT MAX(id) FROM event_revisions WHERE event_id=e.id)
             WHERE (?='all' OR (e.kind='complete' AND NOT COALESCE(json_extract(r.payload,'$.undo'),0)))
             ORDER BY e.id DESC LIMIT ? OFFSET ?''', (kind, limit, offset)).fetchall()
        result = []
        for row in rows:
            item = dict(row)
            item['payload'] = {**json.loads(item['payload']), **json.loads(item.pop('revision_payload') or '{}')}
            item['undone'] = bool(item['payload'].get('undo'))
            result.append(item)
        return result

    @app.post('/api/categories', status_code=201)
    def add_category(data: CategoryInput, session: Session, db: DB):
        name = data.name.strip()
        if not name:
            raise HTTPException(422, 'Bitte einen Namen eingeben.')
        key = db.execute('INSERT INTO categories(name) VALUES (?)', (name,)).lastrowid
        return {'id': key, 'name': name}

    @app.put('/api/categories/{category_id}')
    def rename_category(category_id: int, data: CategoryInput, session: Session, db: DB):
        if not data.name.strip():
            raise HTTPException(422, 'Bitte einen Namen eingeben.')
        cursor = db.execute('UPDATE categories SET name=? WHERE id=?', (data.name.strip(), category_id))
        if not cursor.rowcount:
            raise HTTPException(404, 'Kategorie nicht gefunden.')
        return {'ok': True}

    @app.delete('/api/categories/{category_id}')
    def delete_category(category_id: int, session: Session, db: DB):
        with transaction(db):
            db.execute('UPDATE tasks SET version=version+1 WHERE category_id=?', (category_id,))
            db.execute('DELETE FROM categories WHERE id=?', (category_id,))
        return {'ok': True}

    @app.put('/api/settings')
    def settings(data: SettingsInput, session: Session, db: DB):
        with transaction(db):
            for index, name in enumerate(data.member_names, 1):
                db.execute('UPDATE members SET name=? WHERE id=?', (name,index))
            db.execute("INSERT INTO settings(key,value) VALUES ('theme',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (data.theme,))
        return {'ok': True}

    @app.get('/api/backup/export')
    def export(session: Session, db: DB):
        db.execute('BEGIN')
        data = backup.export_data(db)
        db.commit()
        return JSONResponse(data, headers={'Content-Disposition': f'attachment; filename="wieder-dran-{app.state.today()}.json"'})

    def restore_content(content: bytes, db):
        # Parsing, validation, filesystem access and SQLite work share one worker.
        try:
            tables = backup.validate_backup(json.loads(content))
        except (ValueError, TypeError, KeyError, UnicodeError, sqlite3.Error) as exc:
            raise HTTPException(422, 'Die Sicherung ist ungültig oder inkonsistent.') from exc
        with transaction(db):
            target = Path(path).parent / 'backups'
            target.mkdir(mode=0o700, exist_ok=True)
            filename = target / f'vor-wiederherstellung-{time.time_ns()}.json'
            with open(filename, 'x', opener=lambda p, flags: os.open(p, flags, 0o600)) as handle:
                json.dump(backup.export_data(db), handle, ensure_ascii=False)
            backup.restore_data(db, tables)

    @app.post('/api/backup/import')
    async def restore(request: Request, response: Response, session: Session, db: DB):
        if request.headers.get('x-confirm-restore') != 'WIEDERHERSTELLEN':
            raise HTTPException(422, 'Bitte das vollständige Ersetzen aller Daten bewusst bestätigen.')
        content = await request.body()
        await run_in_threadpool(restore_content, content, db)
        response.delete_cookie(security.COOKIE, path='/')
        return {'ok': True, 'message': 'Sicherung wiederhergestellt. Bitte mit dem Passwort der Sicherung anmelden.'}

    def import_csv_content(content: bytes, db, current):
        try:
            text = content.decode('utf-8-sig')
            if not text.strip():
                raise ValueError('Die CSV ist leer.')
            parsed = backup.parse_csv(text)
            with transaction(db):
                ids = backup.import_csv(db, parsed, current)
            return {'imported': len(ids)}
        except (ValueError, UnicodeError) as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.post('/api/import/csv')
    async def csv_import(request: Request, session: Session, db: DB):
        content = await request.body()
        return await run_in_threadpool(import_csv_content, content, db, app.state.today())

    static = Path(os.getenv('STATIC_DIR', str(Path(__file__).resolve().parents[2] / 'frontend' / 'dist'))).resolve()
    if (static / 'assets').is_dir():
        app.mount('/assets', StaticFiles(directory=static / 'assets'), name='assets')

    @app.get('/{url_path:path}')
    def frontend(url_path: str):
        if url_path.startswith('api/'):
            raise HTTPException(404, 'API-Endpunkt nicht gefunden.')
        candidate = (static / url_path).resolve()
        if candidate.is_relative_to(static) and candidate.is_file():
            return FileResponse(candidate)
        if (static / 'index.html').is_file():
            return FileResponse(static / 'index.html', headers={'Cache-Control': 'no-cache'})
        raise HTTPException(503, 'Frontend noch nicht gebaut. Bitte npm run build ausführen.')

    return app


app = create_app()
