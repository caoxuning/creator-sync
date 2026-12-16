"""Bounded local fallback for cleanup obligations while PostgreSQL is unavailable."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import stat
import tempfile
import time

from sqlalchemy.dialects.postgresql import insert

from app.models import MediaCleanup
from app.services import catalog_media as media

JOURNAL_NAME = '.cleanup-journal.json'
LOCK_NAME = '.cleanup-journal.lock'
MAX_BYTES = 65536
MAX_KEYS = 1000


def _path(root, name):
    path = root / name
    if root.is_symlink() or root.is_junction() or path.is_symlink() or path.is_junction() or path.resolve().parent != root.resolve():
        raise media.storage_error()
    return path


def _open(root, name, flags):
    path = _path(root, name)
    fd = os.open(path, flags | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_BINARY', 0), 0o600)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not os.path.samestat(info, os.stat(path, follow_symlinks=False)):
            raise media.storage_error()
        return fd
    except BaseException:
        os.close(fd)
        raise


@contextmanager
def _locked(root):
    fd = _open(root, LOCK_NAME, os.O_CREAT | os.O_RDWR)
    acquired = False
    try:
        deadline = time.monotonic() + 3
        while not acquired:
            try:
                if os.name == 'nt':
                    import msvcrt
                    msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                acquired = True
            except OSError:
                if time.monotonic() >= deadline:
                    raise media.storage_error() from None
                time.sleep(0.01)
        yield
    finally:
        # Closing the descriptor also releases the process-level lock.
        os.close(fd)


def _keys(root, values):
    if len(values) > MAX_KEYS or any(not isinstance(key, str) for key in values):
        raise media.storage_error()
    for key in values:
        media.path_for(root, key)
    return set(values)


def _read(root):
    try:
        fd = _open(root, JOURNAL_NAME, os.O_RDONLY)
    except FileNotFoundError:
        return set()
    with os.fdopen(fd, 'rb') as source:
        raw = source.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise media.storage_error()
    try:
        data = json.loads(raw)
    except (ValueError, UnicodeError):
        raise media.storage_error() from None
    if not isinstance(data, dict) or set(data) != {'version', 'keys'} or type(data['version']) is not int or data['version'] != 1 or not isinstance(data['keys'], list):
        raise media.storage_error()
    return _keys(root, data['keys'])


def record(root, keys):
    temporary = None
    try:
        with _locked(root):
            merged = _keys(root, sorted(_read(root) | _keys(root, keys)))
            raw = json.dumps({'version': 1, 'keys': sorted(merged)}, separators=(',', ':')).encode('ascii')
            if len(raw) > MAX_BYTES:
                raise media.storage_error()
            fd, name = tempfile.mkstemp(prefix='.cleanup-journal-', suffix='.tmp', dir=root)
            temporary = Path(name)
            with os.fdopen(fd, 'wb') as target:
                target.write(raw)
                target.flush()
                os.fsync(target.fileno())
            os.replace(temporary, _path(root, JOURNAL_NAME))
            temporary = None
    except OSError:
        raise media.storage_error() from None
    finally:
        if temporary is not None:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                pass


def restore(db, root):
    path = _path(root, JOURNAL_NAME)
    if not path.exists():
        return
    with _locked(root):
        keys = _read(root)
        if keys:
            db.execute(insert(MediaCleanup).values([
                {'storage_key': key, 'attempts': 1, 'last_error': 'storage_unavailable'}
                for key in sorted(keys)
            ]).on_conflict_do_nothing(index_elements=['storage_key']))
            db.commit()
        # Keep the journal until its obligations are committed independently of drain.
        _path(root, JOURNAL_NAME).unlink(missing_ok=True)
