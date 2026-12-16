from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.models import Base
from test_multi_cooperation import migration_config
from test_marketplace import market, listing, publish
from test_platform_accounts_schema import rows

TABLES = {'public_content_restrictions', 'public_content_actions'}
HEAD = '0025_public_governance'


def test_models_registered_and_exact_metadata(database):
    assert TABLES <= set(Base.metadata.tables)
    from app.models import PublicContentAction, PublicContentRestriction
    assert {PublicContentAction.__tablename__, PublicContentRestriction.__tablename__} == TABLES
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT current_schema()')).startswith('test_')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert compare_metadata(MigrationContext.configure(conn, opts={'compare_type': True}), Base.metadata) == []


def test_empty_migration_conserves_all_original_rows(client, market, database):
    path, row = listing(client, market)
    publish(client, path, row)
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0024_platform_accounts')
        old = set(inspect(conn).get_table_names())
        before = rows(conn, old)
        assert sum(map(len, before.values())) > 0
        command.upgrade(migration_config(conn), HEAD)
        assert set(inspect(conn).get_table_names()) == old | TABLES
        assert rows(conn, old) == before
        for table in TABLES:
            assert conn.scalar(text(f'SELECT count(*) FROM {table}')) == 0
        command.downgrade(migration_config(conn), '0024_platform_accounts')
        assert set(inspect(conn).get_table_names()) == old
        assert rows(conn, old) == before
        command.upgrade(migration_config(conn), HEAD)
        assert rows(conn, old) == before


@pytest.mark.parametrize('table', sorted(TABLES))
def test_nonempty_downgrade_refused(client, market, database, table):
    _, row = listing(client, market)
    with database.engine.begin() as conn:
        if table == 'public_content_restrictions':
            conn.execute(text('INSERT INTO public_content_restrictions(listing_id,blocked,version) VALUES (:id,true,1)'), {'id': UUID(row['id'])})
        else:
            uid = conn.scalar(text('SELECT id FROM users LIMIT 1'))
            conn.execute(text("INSERT INTO public_content_actions(id,actor_id,listing_id,request_id,request_payload,blocked,reason) VALUES (:id,:uid,:lid,:rid,'{}',true,'review')"),
                         {'id': uuid4(), 'uid': uid, 'lid': UUID(row['id']), 'rid': uuid4()})
        before = rows(conn, TABLES)
        with pytest.raises(RuntimeError, match='Public governance data exists'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0024_platform_accounts')
        assert rows(conn, TABLES) == before
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


@pytest.mark.parametrize('case', ['zero_version','empty_reason','long_reason','array_payload','array_snapshot','zero_published_version','duplicate_request','unknown_listing','unknown_actor'])
def test_database_constraints(client, market, database, case):
    _,row = listing(client,market)
    with database.engine.begin() as conn:
        uid = conn.scalar(text('SELECT id FROM users LIMIT 1'))
        if case == 'zero_version':
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(text('INSERT INTO public_content_restrictions(listing_id,blocked,version) VALUES (:id,true,0)'), {'id':UUID(row['id'])})
            return
        query = text('''INSERT INTO public_content_actions(id,actor_id,listing_id,request_id,request_payload,blocked,reason,public_snapshot,published_version)
            VALUES (:id,:uid,:lid,:rid,CAST(:payload AS jsonb),true,:reason,CAST(:snapshot AS jsonb),:version)''')
        params = dict(id=uuid4(),uid=uid,lid=UUID(row['id']),rid=uuid4(),payload='{}',reason='review',snapshot=None,version=None)
        if case == 'duplicate_request':
            conn.execute(query,params)
            params['id'] = uuid4()
        elif case == 'unknown_actor': params['uid'] = uuid4()
        elif case == 'unknown_listing': params['lid'] = uuid4()
        elif case == 'array_payload': params['payload'] = '[]'
        elif case == 'array_snapshot': params['snapshot'] = '[]'
        elif case == 'zero_published_version': params['version'] = 0
        else: params['reason'] = '' if case == 'empty_reason' else 'x'*1001
        with pytest.raises(IntegrityError), conn.begin_nested():
            conn.execute(query,params)
