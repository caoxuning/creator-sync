"""Disposable real API for browser tests; never grants in the public schema."""
import json
import os
import re
import socket
import sys
import threading
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.config import Settings
from app.db import Database
from app.main import create_app
from app.schemas import RegisterInput
from app.services import accounts
from app.evidence_embedding_client import DEFAULT_MODEL_FINGERPRINT
from app.page_generation_client import DEFAULT_GENERATION_FINGERPRINT


def run():
    import uvicorn
    from app.platform_models import PlatformAdministrator

    root = Path(__file__).resolve().parents[1]
    password = os.environ['PLATFORM_BROWSER_PASSWORD']
    if len(password) < 20:
        raise ValueError('A unique test password is required')
    url = os.environ['DATABASE_URL']
    schema = 'test_' + uuid4().hex
    if not re.fullmatch(r'test_[0-9a-f]{32}', schema):
        raise ValueError('Invalid isolated schema')
    admin = create_engine(make_url(url).set(drivername='postgresql+psycopg'), hide_parameters=True)
    database = None
    server = None
    thread = None
    listener = None
    try:
        with admin.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        database = Database(url, schema=schema)
        cfg = Config(str(root / 'apps/api/alembic.ini'))
        cfg.set_main_option('script_location', str(root / 'apps/api/migrations'))
        with database.engine.begin() as connection:
            cfg.attributes['connection'] = connection
            command.upgrade(cfg, 'head')
        with database.sessions() as session:
            assert session.execute(text('SELECT current_schema()')).scalar_one() == schema
            email = f'platform-browser-{uuid4().hex}@example.com'
            user, _, _ = accounts.register(session, RegisterInput(email=email, password=password, name='独立平台验收管理员'))
            session.add(PlatformAdministrator(user_id=user.id, active=True))
            session.commit()
            user_id = str(user.id)
        for port in range(9301, 9400):
            candidate = socket.socket()
            try:
                candidate.bind(('127.0.0.1', port))
                candidate.listen(128)
                listener = candidate
                break
            except OSError:
                candidate.close()
        if listener is None:
            raise RuntimeError('No isolated 9-prefix port is free')
        private = root / '.runtime/platform-browser' / schema
        private.mkdir(parents=True)
        settings = Settings(database_url=url, environment='test', app_origins=os.environ.get('PLATFORM_BROWSER_ORIGIN', 'http://127.0.0.1:9001'), cookie_secure=False, catalog_storage_dir=private,
                            evidence_embedding_url=os.environ.get('PLATFORM_BROWSER_EVIDENCE_URL', ''),
                            evidence_embedding_fingerprint=os.environ.get('PLATFORM_BROWSER_EVIDENCE_FINGERPRINT') or DEFAULT_MODEL_FINGERPRINT,
                            page_generation_url=os.environ.get('PLATFORM_BROWSER_GENERATION_URL', ''),
                            page_generation_fingerprint=os.environ.get('PLATFORM_BROWSER_GENERATION_FINGERPRINT') or DEFAULT_GENERATION_FINGERPRINT,
                            page_generation_timeout_seconds=float(os.environ.get('PLATFORM_BROWSER_GENERATION_TIMEOUT', '45')),
                            page_generation_task_limit=int(os.environ.get('PLATFORM_BROWSER_GENERATION_LIMIT', '20')),
                            page_generation_evidence_mode=os.environ.get('PLATFORM_BROWSER_GENERATION_EVIDENCE_MODE', 'hybrid'))
        server = uvicorn.Server(uvicorn.Config(create_app(settings=settings, database=database), log_level='critical', access_log=False, timeout_keep_alive=60))
        thread = threading.Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        thread.start()
        deadline = time.monotonic() + 20
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(.02)
        if not server.started:
            raise RuntimeError('Isolated API failed to start')
        print(json.dumps({'port': listener.getsockname()[1], 'schema': schema, 'email': email, 'user_id': user_id}), flush=True)
        for line in sys.stdin:
            if line.strip() == 'stop':
                break
            if line.strip().startswith('expire-invitation '):
                # Test preparation only (U02-01): move a real invitation's expiry
                # into the past inside this disposable schema; no product clock API.
                from app.models import Invitation
                identifier = line.strip().split(' ', 1)[1]
                with database.sessions() as session:
                    assert session.execute(text('SELECT current_schema()')).scalar_one() == schema
                    invitation = session.get(Invitation, UUID(identifier))
                    if invitation is None:
                        raise ValueError('Invitation not found in isolated schema')
                    invitation.expires_at = datetime.now(UTC) - timedelta(seconds=1)
                    session.commit()
                print(json.dumps({'expired_invitation': identifier}), flush=True)
            if line.strip().startswith('build-evidence-index '):
                # Test preparation only: run the same index builder the Worker uses,
                # inside the disposable schema, against the configured loopback service.
                from app.services import evidence_index
                parts = line.strip().split(' ')
                if len(parts) != 4 or not settings.evidence_embedding_url:
                    print(json.dumps({'error': 'invalid_evidence_index_prep'}), flush=True)
                    continue
                try:
                    ids = evidence_index.validate_job(*parts[1:])
                    result = evidence_index.run_index_build(database, settings, *ids)
                except Exception:
                    print(json.dumps({'error': 'evidence_index_prep_failed'}), flush=True)
                    continue
                print(json.dumps({'built_evidence_index': result}), flush=True)
            if line.strip() == 'revoke-test-admin':
                with database.sessions() as session:
                    assert session.execute(text('SELECT current_schema()')).scalar_one() == schema
                    grant = session.get(PlatformAdministrator, user.id)
                    grant.active = False
                    session.commit()
                print(json.dumps({'revoked_test_admin': user_id}), flush=True)
    finally:
        if server:
            server.should_exit = True
        if thread:
            thread.join(timeout=20)
            if thread.is_alive():
                raise RuntimeError('Isolated API did not stop')
        if listener:
            listener.close()
        if database:
            database.engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin.dispose()


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        # Exception messages can contain database URLs or authentication details.
        print(type(error).__name__, file=sys.stderr, flush=True)
        raise SystemExit(1) from None
