"""Stage-one contract: real PG only, no public migration or authentication changes."""
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.models import Base
from test_multi_cooperation import migration_config
from test_cooperations import cooperation
from test_brand import brand_api
from test_catalog import catalog


TABLES = {'platform_administrators', 'platform_account_statuses', 'platform_account_actions'}
HEAD = '0024_platform_accounts'


def rows(conn, tables):
    return {name: sorted(conn.scalars(text(f'SELECT to_jsonb(t)::text FROM "{name}" t')).all())
            for name in tables if name != 'alembic_version'}


def test_models_registered_and_exact_pg_metadata(database):
    assert TABLES <= set(Base.metadata.tables)
    from app.models import PlatformAdministrator, PlatformAccountStatus, PlatformAccountAction
    assert {m.__tablename__ for m in (PlatformAdministrator, PlatformAccountStatus, PlatformAccountAction)} == TABLES
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT current_schema()')).startswith('test_')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert compare_metadata(MigrationContext.configure(conn, opts={'compare_type': True}), Base.metadata) == []


def test_additive_empty_migration_conserves_every_old_row(client, cooperation, database):
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), HEAD)
        command.downgrade(migration_config(conn), '0023_inbox_reads')
        old_tables = set(inspect(conn).get_table_names())
        before = rows(conn, old_tables)
        assert sum(map(len, before.values())) > 0
        command.upgrade(migration_config(conn), HEAD)
        assert set(inspect(conn).get_table_names()) == old_tables | TABLES
        assert rows(conn, old_tables) == before
        for table in TABLES:
            assert conn.scalar(text(f'SELECT count(*) FROM {table}')) == 0
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == HEAD
        command.downgrade(migration_config(conn), '0023_inbox_reads')
        assert set(inspect(conn).get_table_names()) == old_tables
        assert rows(conn, old_tables) == before
        command.upgrade(migration_config(conn), HEAD)
        assert rows(conn, old_tables) == before


def insert_row(conn, table, uid):
    if table == 'platform_administrators':
        conn.execute(text(f'INSERT INTO {table}(user_id,active) VALUES (:uid,true)'), {'uid': uid})
    elif table == 'platform_account_statuses':
        conn.execute(text(f'INSERT INTO {table}(user_id,suspended,version) VALUES (:uid,true,1)'), {'uid': uid})
    else:
        conn.execute(text(f'''INSERT INTO {table}
            (id,actor_id,target_user_id,request_id,request_payload,previous_suspended,suspended,reason)
            VALUES (:id,:uid,:uid,:request,'{{}}',false,true,'test')'''),
            {'id': uuid4(), 'uid': uid, 'request': uuid4()})


@pytest.mark.parametrize('table', sorted(TABLES))
def test_nonempty_downgrade_refused_atomically(database, register, table):
    user, _ = register()
    with database.engine.begin() as conn:
        insert_row(conn, table, UUID(user['id']))
        before = rows(conn, TABLES)
        with pytest.raises(RuntimeError, match='Platform account data exists'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0023_inbox_reads')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert rows(conn, TABLES) == before
        assert TABLES <= set(inspect(conn).get_table_names())


@pytest.mark.parametrize('table', sorted(TABLES))
def test_foreign_keys_reject_unknown_users(database, table):
    with database.engine.begin() as conn:
        with pytest.raises(IntegrityError), conn.begin_nested():
            insert_row(conn, table, uuid4())


@pytest.mark.parametrize('case', ['zero_version', 'negative_version', 'empty_reason', 'long_reason', 'array_payload', 'duplicate_request'])
def test_status_action_constraints(database, register, case):
    user, _ = register()
    uid = UUID(user['id'])
    with database.engine.begin() as conn:
        if case.endswith('version'):
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(text('INSERT INTO platform_account_statuses(user_id,suspended,version) VALUES (:uid,false,:v)'),
                             {'uid': uid, 'v': 0 if case == 'zero_version' else -1})
        else:
            values = {'id': uuid4(), 'uid': uid, 'request': uuid4(), 'reason': 'test', 'payload': '{}'}
            query = text('''INSERT INTO platform_account_actions
                (id,actor_id,target_user_id,request_id,request_payload,previous_suspended,suspended,reason)
                VALUES (:id,:uid,:uid,:request,CAST(:payload AS jsonb),false,true,:reason)''')
            if case == 'duplicate_request':
                conn.execute(query, values)
                values['id'] = uuid4()
            elif case == 'array_payload':
                values['payload'] = '[]'
            else:
                values['reason'] = '' if case == 'empty_reason' else 'x' * 1001
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(query, values)
