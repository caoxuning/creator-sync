"""Persistent, loopback-only C acceptance fixture. Never seeds or migrates public."""
import hashlib
import json
import os
import re
import secrets
import socket
import stat
import subprocess
import sys
from pathlib import Path
from uuid import UUID, uuid4

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / 'apps/web/.private'
CONFIG = PRIVATE / 'c-accounts-localhost.json'
SLOTS = ('brand', 'creatorA', 'creatorB', 'platform')
sys.path.insert(0, str(ROOT / 'apps/api'))


def assert_schema(schema):
    if not isinstance(schema, str) or not re.fullmatch(r'test_[0-9a-f]{32}', schema):
        raise ValueError('Only random isolated test schemas are allowed')


def private_acl(path, check=False):
    if os.name == 'nt':
        result = subprocess.run([
            r'C:\Program Files\PowerShell\7\pwsh.exe', '-NoLogo', '-NoProfile',
            '-NonInteractive', '-File', str(ROOT / 'scripts/c-demo-private.ps1'),
            *(['-Check'] if check else []),
        ], env={**os.environ, 'C_DEMO_PRIVATE_PATH': str(path)}, capture_output=True)
        if result.returncode:
            raise ValueError('Unsafe private file permissions')
    elif check:
        info = path.stat()
        if info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise ValueError('Unsafe private file permissions')
    else:
        path.chmod(0o600)


def safe_directory():
    if not PRIVATE.exists():
        PRIVATE.mkdir(mode=0o700)
    if PRIVATE.is_symlink() or PRIVATE.resolve() != ROOT.resolve() / 'apps/web/.private':
        raise ValueError('Unsafe private directory')
    if getattr(PRIVATE.lstat(), 'st_file_attributes', 0) & 0x400:
        raise ValueError('Private reparse point refused')


def validate_config(c):
    if not isinstance(c, dict) or set(c) != {'version', 'instance', 'schema', 'apiBase', 'webOrigin', 'accounts'}:
        raise ValueError('Invalid private fixture')
    assert_schema(c['schema'])
    if c['version'] != 1 or c['schema'] != 'test_' + c['instance'] or c['apiBase'] != 'http://127.0.0.1:9052' or c['webOrigin'] != 'http://localhost:9051' or set(c['accounts']) != set(SLOTS):
        raise ValueError('Invalid fixture boundary')
    users, spaces = set(), set()
    for slot in SLOTS:
        a = c['accounts'][slot]
        if set(a) != {'email', 'password', 'userId', 'workspaceId'} or a['email'] != f'c-{slot.lower()}-{c["instance"]}@example.com' or not re.fullmatch(r'[\w-]{40,128}', a['password'], re.ASCII):
            raise ValueError('Invalid fixture account')
        uid = str(UUID(a['userId']))
        if uid != a['userId'] or uid in users:
            raise ValueError('Duplicate or invalid identity')
        users.add(uid)
        if slot == 'platform':
            if a['workspaceId'] is not None:
                raise ValueError('Administrator must have no workspace')
        else:
            wid = str(UUID(a['workspaceId']))
            if wid != a['workspaceId'] or wid in spaces:
                raise ValueError('Independent workspaces required')
            spaces.add(wid)
    return c


def load_config():
    safe_directory()
    info = CONFIG.lstat()
    if not stat.S_ISREG(info.st_mode) or CONFIG.is_symlink() or info.st_nlink != 1 or info.st_size > 16384 or getattr(info, 'st_file_attributes', 0) & 0x400:
        raise ValueError('Unsafe private fixture')
    private_acl(CONFIG, check=True)
    with CONFIG.open('r', encoding='utf-8') as file:
        current = os.fstat(file.fileno())
        if (info.st_ino, info.st_dev, info.st_size) != (current.st_ino, current.st_dev, current.st_size):
            raise ValueError('Private fixture changed')
        return validate_config(json.load(file))


def create_config(c):
    validate_config(c)
    safe_directory()
    temporary = PRIVATE / ('c-accounts.' + uuid4().hex + '.tmp')
    try:
        with temporary.open('x', encoding='utf-8') as file:
            private_acl(temporary)
            json.dump(c, file)
            file.flush()
            os.fsync(file.fileno())
        safe_directory()
        # A hard link publishes a complete file atomically, refusing any existing destination.
        os.link(temporary, CONFIG)
    finally:
        if temporary.exists():
            temporary.unlink()


def fingerprint(c):
    return hashlib.sha256(json.dumps(c, sort_keys=True).encode()).hexdigest()


def initialize(url):
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, select, text
    from sqlalchemy.engine import make_url
    from app.db import Database
    from app.models import Membership, SessionToken, User, Workspace
    from app.platform_models import PlatformAdministrator
    from app.schemas import RegisterInput, WorkspaceInput
    from app.security import token_digest, verify_password
    from app.services import accounts, workspaces

    safe_directory()
    # lexists also detects broken symlinks: never treat them as a fresh initialization.
    fresh = not os.path.lexists(CONFIG)
    if fresh:
        instance = uuid4().hex
        c = dict(version=1, instance=instance, schema='test_' + instance,
                 apiBase='http://127.0.0.1:9052', webOrigin='http://localhost:9051', accounts={})
    else:
        c = load_config()
    assert_schema(c['schema'])
    admin = create_engine(make_url(url).set(drivername='postgresql+psycopg'), hide_parameters=True)
    database = Database(url, schema=c['schema'])
    try:
        if fresh:
            with admin.begin() as connection:
                connection.execute(text(f'CREATE SCHEMA "{c["schema"]}"'))
        with database.engine.begin() as connection:
            if connection.execute(text('SELECT current_schema()')).scalar_one() != c['schema']:
                raise ValueError('Schema mismatch; refusing all writes')
            if not fresh:
                saved = connection.execute(text('SELECT fingerprint FROM c_demo_fixture WHERE singleton = 1')).scalar_one()
                if saved != fingerprint(c):
                    raise ValueError('Fixture ownership mismatch; no repairs permitted')
            cfg = Config(str(ROOT / 'apps/api/alembic.ini'))
            cfg.set_main_option('script_location', str(ROOT / 'apps/api/migrations'))
            cfg.attributes['connection'] = connection
            command.upgrade(cfg, 'head')
        with database.sessions() as session:
            def isolated():
                if session.execute(text('SELECT current_schema()')).scalar_one() != c['schema']:
                    raise ValueError('Schema mismatch')
            isolated()
            if fresh:
                for slot in SLOTS:
                    isolated()
                    password = secrets.token_urlsafe(36)
                    email = f'c-{slot.lower()}-{c["instance"]}@example.com'
                    user, raw, _ = accounts.register(session, RegisterInput(email=email, password=password, name=f'C demo {slot}'))
                    session.delete(session.scalar(select(SessionToken).where(SessionToken.token_hash == token_digest(raw))))
                    session.commit()
                    wid = None
                    if slot != 'platform':
                        isolated()
                        space = workspaces.create(session, user, WorkspaceInput(name=f'C demo {slot} {c["instance"][:8]}', kind='client' if slot == 'brand' else 'creator'))
                        wid = str(space.id)
                    else:
                        isolated()
                        session.add(PlatformAdministrator(user_id=user.id, active=True))
                        session.commit()
                    c['accounts'][slot] = dict(email=email, password=password, userId=str(user.id), workspaceId=wid)
                validate_config(c)
                isolated()
                session.execute(text('CREATE TABLE c_demo_fixture (singleton integer PRIMARY KEY CHECK (singleton=1), fingerprint varchar(64) NOT NULL)'))
                session.execute(text('INSERT INTO c_demo_fixture VALUES (1, :fingerprint)'), {'fingerprint': fingerprint(c)})
                session.commit()
                create_config(c)
            for slot in SLOTS:
                isolated()
                a = c['accounts'][slot]
                user = session.get(User, UUID(a['userId']))
                if user is None or user.email != a['email'] or not verify_password(user.password_hash, a['password']):
                    raise ValueError('Fixture identity changed; no reset permitted')
                memberships = list(session.scalars(select(Membership).where(Membership.user_id == user.id)))
                grant = session.get(PlatformAdministrator, user.id)
                if slot == 'platform':
                    if memberships or not grant or not grant.active:
                        raise ValueError('Independent administrator changed')
                else:
                    space = session.get(Workspace, UUID(a['workspaceId']))
                    if len(memberships) != 1 or str(memberships[0].workspace_id) != a['workspaceId'] or memberships[0].role != 'owner' or space is None or space.kind != ('client' if slot == 'brand' else 'creator') or grant:
                        raise ValueError('Fixture membership changed; no repairs permitted')
        return database, c
    except BaseException:
        database.engine.dispose()
        raise
    finally:
        admin.dispose()


def run():
    import uvicorn
    from app.config import Settings
    from app.main import create_app
    pointer = os.environ.get('C_DEMO_ENV_FILE')
    if pointer:
        path = Path(pointer).absolute()
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or path.is_symlink() or path.resolve() != path or info.st_nlink != 1 or info.st_size > 8192:
            raise ValueError('Unsafe daemon environment file')
        private_acl(path, check=True)
        values = json.loads(path.read_text(encoding='utf-8'))
        if set(values) != {'DATABASE_URL'} or not isinstance(values['DATABASE_URL'], str):
            raise ValueError('Invalid daemon environment file')
        url = values['DATABASE_URL']
    else:
        url = os.environ['DATABASE_URL']
    # Reserve the socket before doing any database writes; never stop another listener.
    listener = socket.socket()
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1) if os.name == 'nt' else None
    listener.bind(('127.0.0.1', 9052))
    listener.listen(128)
    database = None
    lock = None
    safe_directory()
    lockpath = PRIVATE / 'c-accounts.lock'
    try:
        lock = lockpath.open('x')
        private_acl(lockpath)
        database, c = initialize(url)
        settings = Settings(database_url=url, environment='test', app_origins=c['webOrigin'], cookie_secure=False,
                            catalog_storage_dir=ROOT / '.runtime/c-demo-storage' / c['schema'])
        app = create_app(settings=settings, database=database)
        @app.get('/c-demo/identity', include_in_schema=False)
        def identity():
            return {'instance': c['instance'], 'schema': c['schema']}
        uvicorn.Server(uvicorn.Config(app, log_level='critical', access_log=False)).run(sockets=[listener])
    finally:
        if lock:
            lock.close()
            lockpath.unlink()
        if database:
            database.engine.dispose()
        listener.close()


if __name__ == '__main__':
    try:
        run()
    except BaseException as error:
        print(type(error).__name__, file=sys.stderr)
        raise SystemExit(1) from None
