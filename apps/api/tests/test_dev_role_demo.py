"""Initializer regression tests against a disposable cluster, never the live fixture."""
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import threading
import time

import pytest


@pytest.fixture
def role_demo_postgres(tmp_path, monkeypatch):
    root = Path(__file__).resolve().parents[3]
    bin_dir = root / '.runtime' / 'postgresql' / 'pgsql' / 'bin'
    if not (bin_dir / 'initdb.exe').is_file():
        pytest.skip('Disposable PostgreSQL binaries unavailable')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    data = tmp_path / 'postgres'
    subprocess.run([str(bin_dir / 'initdb.exe'), '-D', str(data), '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C'], check=True, capture_output=True, timeout=60)
    # Both data and log paths are owned by this test's unique tmp_path.
    subprocess.run([str(bin_dir / 'pg_ctl.exe'), '-D', str(data), '-l', str(tmp_path / 'postgres.log'), '-o', f'-h 127.0.0.1 -p {port}', '-w', 'start'], check=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    url = f'postgresql+psycopg://postgres@127.0.0.1:{port}/postgres'
    monkeypatch.setenv('TEST_DATABASE_URL', url)
    monkeypatch.setenv('DATABASE_URL', url)
    try:
        yield
    finally:
        subprocess.run([str(bin_dir / 'pg_ctl.exe'), '-D', str(data), '-m', 'fast', '-w', 'stop'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)


def test_dev_role_demo_real_api(role_demo_postgres, database, tmp_path):
    import uvicorn
    from app.main import create_app

    root = Path(__file__).resolve().parents[3]
    node = shutil.which('node')
    assert node, 'Node 24+ required'
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        sock.listen(128)
        server = uvicorn.Server(uvicorn.Config(create_app(database=database), log_level='critical', access_log=False))
        thread = threading.Thread(target=server.run, kwargs={'sockets':[sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 20
            while not server.started and thread.is_alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            assert server.started, 'Disposable test API failed to start'
            with database.engine.connect() as connection:
                schema = connection.exec_driver_sql('SELECT current_schema()').scalar_one()
            env = {
                **os.environ,
                'ROLE_DEMO_TEST_API_BASE':f'http://127.0.0.1:{sock.getsockname()[1]}',
                'ROLE_DEMO_TEST_PYTHON':sys.executable,
                'ROLE_DEMO_TEST_SCHEMA':schema,
            }
            files = sorted(str(path) for path in (root / 'apps/web/tests').glob('*.test.mjs'))
            result = subprocess.run([node, '--test', *files], cwd=root, env=env, capture_output=True, text=True, timeout=300)
            # Test assertions deliberately avoid including generated credentials.
            print(result.stdout)
            assert result.returncode == 0, 'Real API initializer regressions failed'
        finally:
            server.should_exit = True
            thread.join(timeout=20)
            assert not thread.is_alive(), 'Disposable API must stop'


if __name__ == '__main__':
    # Test fixture aging only. Normal issue/revoke/accept still use unchanged API routes.
    from sqlalchemy import text
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.db import Database

    assert sys.argv[1] == '--expire'
    schema = os.environ['ROLE_DEMO_TEST_SCHEMA']
    assert schema.startswith('test_') and len(schema) == 37
    db = Database(os.environ['TEST_DATABASE_URL'], schema=schema)
    try:
        with db.engine.begin() as connection:
            result = connection.execute(text("UPDATE invitations SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE id = :id AND status = 'pending' AND email LIKE 'dev-role-%@example.com'"), {'id':sys.argv[2]})
            assert result.rowcount == 1
    finally:
        db.engine.dispose()
