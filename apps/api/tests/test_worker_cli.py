import json
from uuid import uuid4

import pytest


def test_worker_cli_enqueue_and_json_only(monkeypatch, capsys):
    from app import worker_cli
    calls = []
    tid = str(uuid4())
    monkeypatch.setattr(worker_cli, 'enqueue_best_effort', lambda settings, limit: calls.append(limit) or tid)
    assert worker_cli.main(['cleanup', '--limit', '17']) == 0
    assert calls == [17]
    assert json.loads(capsys.readouterr().out) == {'task_id': tid, 'state': 'QUEUED'}
    monkeypatch.setattr(worker_cli, 'enqueue_best_effort', lambda *args: None)
    assert worker_cli.main(['cleanup']) == 1
    assert json.loads(capsys.readouterr().out) == {'error': 'worker_unavailable'}


@pytest.mark.parametrize('args', [['status', 'secret-invalid'], ['cleanup', '--limit', '101'], ['status', str(uuid4()), '--wait', '61']])
def test_worker_cli_safe_validation(args, capsys):
    from app import worker_cli
    assert worker_cli.main(args) == 2
    assert json.loads(capsys.readouterr().out) == {'error': 'invalid_worker_command'}


def test_worker_cli_status_does_not_return_raw_error(monkeypatch, capsys):
    from app import worker_cli
    class Result:
        state = 'FAILURE'
        result = RuntimeError('secret-path-password')
    class Worker:
        def AsyncResult(self, tid):
            return Result()
        def close(self):
            pass
    monkeypatch.setattr(worker_cli, 'create_worker', lambda settings: Worker())
    tid = str(uuid4())
    assert worker_cli.main(['status', tid]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload == {'task_id': tid, 'state': 'FAILURE', 'error': 'cleanup_failed'}


def test_worker_cli_status_backend_failure(monkeypatch, capsys):
    from app import worker_cli
    def broken(*args):
        raise RuntimeError('secret-path-password')
    monkeypatch.setattr(worker_cli, 'create_worker', broken)
    assert worker_cli.main(['status', str(uuid4())]) == 1
    assert json.loads(capsys.readouterr().out) == {'error': 'worker_unavailable'}


def test_worker_cli_invalid_environment_never_prints_traceback(monkeypatch):
    import subprocess
    import sys
    from pathlib import Path
    monkeypatch.setenv('REDIS_URL', 'http://:private-password@localhost/0')
    result = subprocess.run([sys.executable, '-m', 'app.worker_cli', 'status', str(uuid4())], cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True, timeout=10)
    assert result.returncode == 1
    assert json.loads(result.stdout) == {'error': 'worker_unavailable'}
    assert result.stderr == ''
