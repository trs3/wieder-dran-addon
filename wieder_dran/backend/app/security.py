import base64
import hashlib
import hmac
import os
import secrets
import time
from fastapi import HTTPException, Request

COOKIE = 'wieder_session'


def hash_password(password):
    salt = os.urandom(16)
    derived = hashlib.scrypt(password.encode(), salt=salt, n=131072, r=8, p=1, dklen=32, maxmem=256*1024*1024)
    return 'scrypt$131072$8$1$' + base64.b64encode(salt).decode() + '$' + base64.b64encode(derived).decode()


def verify_password(password, encoded):
    try:
        algorithm, n, r, p, salt, expected = encoded.split('$')
        if algorithm != 'scrypt' or (int(n), int(r), int(p)) != (131072, 8, 1):
            return False
        digest = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32, maxmem=256*1024*1024)
        return hmac.compare_digest(digest, base64.b64decode(expected))
    except (ValueError, TypeError):
        return False


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def check_origin(request: Request):
    origin = request.headers.get('origin')
    expected = request.app.state.origin
    if request.headers.get('sec-fetch-site') == 'cross-site' or (origin and origin.rstrip('/') != expected):
        raise HTTPException(403, 'Dieser Ursprung ist nicht erlaubt.')


def authenticated(request: Request, db):
    token = request.cookies.get(COOKIE, '')
    row = db.execute('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?', (token_hash(token), time.time())).fetchone()
    if not row:
        raise HTTPException(401, 'Bitte anmelden.')
    if request.method not in ('GET', 'HEAD', 'OPTIONS'):
        check_origin(request)
        if not hmac.compare_digest(request.headers.get('x-csrf-token', ''), row['csrf']):
            raise HTTPException(403, 'Die Sitzung muss neu geladen werden (CSRF-Schutz).')
    return row


def new_session(db):
    token, csrf = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    db.execute('DELETE FROM sessions WHERE expires_at<?', (time.time(),))
    db.execute('INSERT INTO sessions VALUES (?,?,?)', (token_hash(token), csrf, time.time() + 30*86400))
    return token, csrf


def valid_password_hash(encoded):
    try:
        algorithm, n, r, p, salt, expected = encoded.split('$')
        return (algorithm, n, r, p) == ('scrypt', '131072', '8', '1') and len(base64.b64decode(salt, validate=True)) == 16 and len(base64.b64decode(expected, validate=True)) == 32
    except (ValueError, TypeError, AttributeError):
        return False
