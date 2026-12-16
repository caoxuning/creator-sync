from pathlib import Path
import re

from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import text


def current_head():
    return ScriptDirectory(str(Path(__file__).resolve().parents[1] / 'migrations')).get_current_head()


def run_revision(connection, revision, direction):
    """Exercise one historical revision without bypassing newer loss guards in a chain."""
    if not re.fullmatch(r'test_[a-f0-9]{32}', connection.scalar(text('SELECT current_schema()'))):
        raise ValueError('Historical revision tests require an isolated test schema')
    if direction not in {'upgrade', 'downgrade'}:
        raise ValueError('Unknown migration direction')
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[1] / 'migrations'))
    with Operations.context(MigrationContext.configure(connection)):
        getattr(scripts.get_revision(revision).module, direction)()
