"""Read Supervisor options before dropping root for the application server."""
import json
import os
from pathlib import Path
import stat
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo


def read_options(path: Path) -> dict[str, str]:
    options = json.loads(path.read_text())
    if not isinstance(options, dict):
        raise ValueError('Die App-Optionen müssen ein Objekt sein.')
    origin = options.get('app_origin', '')
    password = options.get('app_password', '')
    timezone = options.get('timezone', 'Europe/Berlin')
    secure = options.get('cookie_secure', False)
    if not all(isinstance(value, str) for value in (origin, password, timezone)) or type(secure) is not bool:
        raise ValueError('Ungültige Typen in den App-Optionen.')
    origin = origin.strip()
    url = urlsplit(origin)
    url.port  # Also validates nonnumeric and out-of-range ports.
    if (url.scheme not in ('http', 'https') or not url.hostname
            or url.username is not None or url.password is not None
            or url.path or url.query or url.fragment
            or any(c.isspace() or ord(c) < 32 for c in origin)):
        raise ValueError('app_origin setzen, z. B. http://192.168.1.20:3001 (ohne Pfad oder abschließenden Schrägstrich).')
    if secure and url.scheme != 'https':
        raise ValueError('cookie_secure benötigt eine HTTPS-Adresse.')
    ZoneInfo(timezone)
    return {'APP_ORIGIN': origin, 'APP_PASSWORD': password,
            'APP_TIMEZONE': timezone, 'TZ': timezone,
            'COOKIE_SECURE': str(secure).lower()}


def prepare_data(directory: Path) -> None:
    directory.mkdir(exist_ok=True)
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError('Das Datenverzeichnis muss ein echtes Verzeichnis sein.')
    for path in (directory, *(directory / name for name in (
            'wieder-dran.sqlite3', 'wieder-dran.sqlite3-wal', 'wieder-dran.sqlite3-shm'))):
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if path != directory and not stat.S_ISREG(info.st_mode):
            raise ValueError(f'Keine reguläre Datenbankdatei: {path.name}')
        if os.geteuid() == 0:
            os.chown(path, 10001, 10001, follow_symlinks=False)
        os.chmod(path, 0o700 if path == directory else 0o600)


def main() -> None:
    os.umask(0o077)
    directory = Path('/data')
    os.environ.update(read_options(directory / 'options.json'))
    os.environ['DATABASE_PATH'] = str(directory / 'wieder-dran.sqlite3')
    prepare_data(directory)
    if os.geteuid() == 0:
        os.setgroups([])
        os.setgid(10001)
        os.setuid(10001)
    os.execvp('uvicorn', ['uvicorn', 'app.main:app', '--host', '0.0.0.0',
                         '--port', '8000', '--workers', '1', '--no-proxy-headers',
                         '--timeout-keep-alive', '5', '--limit-concurrency', '100'])


if __name__ == '__main__':
    main()
