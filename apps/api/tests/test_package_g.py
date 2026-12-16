from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import inspect, text

from test_brand import brand_api
from test_catalog import auth, catalog, error, ok
from test_cooperations import accepted, action, confirm, cooperation, draft, submitted
from test_marketplace import market, listing, publish, payload, ready_brief
from test_multi_cooperation import multi, invite, quote


def priced_lines():
    return [dict(id=str(uuid4()), title='Base', quantity=2, unit_amount_minor=5000, optional=False, selected=True, source_option_key=None),
            dict(id=str(uuid4()), title='Extra', quantity=1, unit_amount_minor=2000, optional=True, selected=True, source_option_key=None),
            dict(id=str(uuid4()), title='Unused', quantity=9, unit_amount_minor=1000, optional=True, selected=False, source_option_key=None)]


def test_line_items_roundtrip_revision_and_exact_order_snapshot(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    lines = priced_lines()
    row = draft(client, c, line_items=lines)
    assert row['quotes'][-1]['line_items'] == lines
    assert row['quotes'][-1]['quantity'] == 3  # pricing quantities never replace delivery quantity
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    first_lines = [dict(item) for item in lines]
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/request-changes', token=c['bt'], comment='Exclude the optional extra'))
    lines = [dict(item) for item in lines]
    lines[0]['unit_amount_minor'] = 6000
    lines[1]['selected'] = False
    row = draft(client, c, line_items=lines)
    assert row['quotes'][0]['line_items'] == first_lines
    assert [i['id'] for i in row['quotes'][-1]['line_items']] == [i['id'] for i in first_lines]
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    result = ok(confirm(client, c, row))
    project = ok(client.get(c['base'] + '/projects/' + result['project_id']))
    assert project['scope_snapshot']['external_quote']['line_items'] == lines
    assert project['deliverables'][0]['required_quantity'] == 3
    with database.engine.begin() as conn:
        from alembic import command
        from test_multi_cooperation import migration_config
        with pytest.raises(RuntimeError, match='line.items'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0031_quote_validity')


@pytest.mark.parametrize('mutation', ['required_off', 'total', 'duplicate', 'fraction', 'bool', 'negative', 'blank', 'overflow'])
def test_line_items_reject_invalid_math_shape_and_required_selection(client, cooperation, mutation):
    c = cooperation
    accepted(client, c)
    lines = priced_lines()
    if mutation == 'required_off': lines[0]['selected'] = False
    if mutation == 'total': lines[1]['selected'] = False
    if mutation == 'duplicate': lines[1]['id'] = lines[0]['id']
    if mutation == 'fraction': lines[0]['quantity'] = 1.5
    if mutation == 'bool': lines[0]['quantity'] = True
    if mutation == 'negative': lines[0]['unit_amount_minor'] = -1
    if mutation == 'blank': lines[0]['title'] = ' '
    if mutation == 'overflow': lines[0]['quantity'] = 999999
    error(action(client, c, '/quotes', amount_minor=12000, due_date='2028-03-31', scope='Scope', revision_limit=1, notes='', line_items=lines), 422, 'invalid_input')


def test_line_items_corrupt_persistence_cannot_submit_or_confirm(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    row = draft(client, c)
    lines = priced_lines()
    lines[0]['selected'] = False
    import json
    with database.engine.begin() as conn:
        conn.execute(text('UPDATE cooperation_quotes SET line_items=CAST(:lines AS jsonb)'), {'lines': json.dumps(lines)})
    error(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'), 409, 'quote_line_items_invalid')
    # A damaged persisted submitted row must also fail final confirmation.
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperation_quotes SET status='submitted'"))
    error(confirm(client, c), 409, 'quote_line_items_invalid')


def test_comparison_source_only_same_brief_published_versions_not_private_drafts(client, multi, register):
    a, b = invite(client, multi, register, 'CompareGA'), invite(client, multi, register, 'CompareGB')
    qa, qb = quote(client, a, 2), quote(client, b, 3)
    old = qa['quotes'][-1]
    ok(action(client, a, '/quotes/' + old['id'] + '/request-changes', token=a['bt'], comment='Revise'))
    private = draft(client, a, line_items=priced_lines())
    auth(client, a['bt'])
    rows = ok(client.get(a['bw'] + '/cooperations', params={'brief_id': a['brief']['id']}))['items']
    assert len(rows) == 2 and {r['brief_id'] for r in rows} == {a['brief']['id']}
    visible = next(r for r in rows if r['id'] == a['row']['id'])
    assert visible['quotes'][-1]['id'] == old['id']
    assert private['quotes'][-1]['id'] not in str(rows)
    assert 'line_items' in visible['quotes'][-1]


def test_submission_defaults_to_seven_days_without_expiring_accepted_invitation(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET expires_at=now()-interval '1 day'"))
    row = draft(client, c)
    start = datetime.now(timezone.utc)
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    expiry = datetime.fromisoformat(row['quotes'][-1]['valid_until'])
    assert start + timedelta(days=7) <= expiry <= datetime.now(timezone.utc) + timedelta(days=7)
    assert row['status'] == 'accepted'
    assert ok(confirm(client, c, row))['project_id']


def test_expired_quote_cannot_confirm_and_creator_revises_without_brand_return(client, cooperation, database):
    c = cooperation
    row = submitted(client, c)
    old = row['quotes'][-1]
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperation_quotes SET valid_until=now()-interval '1 second'"))
    error(confirm(client, c, row), 409, 'quote_expired')
    assert ok(client.get(c['bw'] + '/cooperations/' + row['id']))['project_id'] is None
    row = draft(client, c, valid_until=(datetime.now(timezone.utc) + timedelta(days=2)).isoformat())
    assert len(row['quotes']) == 2 and row['quotes'][-1]['sequence'] == 2
    assert row['quotes'][0]['id'] == old['id']
    error(action(client, c, '/quotes/' + old['id'] + '/submit'), 409, 'quote_not_current')
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    auth(client, c['bt'])
    error(action(client, c, '/quotes/' + old['id'] + '/confirm', token=c['bt'], brief_version=row['brief_version'], quote_version=old['version']), 409, 'quote_not_current')
    assert ok(confirm(client, c, row))['project_id']


def test_explicit_expiry_is_aware_and_future_at_submission(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    error(draft_response(client, c, '2030-01-01T10:00:00'), 422, 'invalid_input')
    row = draft(client, c, valid_until='2020-01-01T10:00:00Z')
    error(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'), 409, 'quote_expired')
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT status FROM cooperation_quotes')) == 'draft'


def draft_response(client, c, expiry):
    return action(client, c, '/quotes', amount_minor=12000, due_date='2028-03-31', scope='Scope', revision_limit=1, notes='', valid_until=expiry)


def test_legacy_null_expiry_is_not_backfilled_and_confirmed_retry_has_no_write(client, cooperation, database):
    c = cooperation
    row = submitted(client, c)
    with database.engine.begin() as conn:
        conn.execute(text('UPDATE cooperation_quotes SET valid_until=NULL'))
    result = ok(confirm(client, c, row))
    assert result['quotes'][-1]['valid_until'] is None
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperation_quotes SET valid_until=now()-interval '1 day'"))
        before = conn.scalar(text('SELECT count(*) FROM audit_events'))
    assert ok(confirm(client, c, row))['project_id'] == result['project_id']
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM audit_events')) == before
        assert conn.scalar(text('SELECT count(*) FROM brand_projects')) == 1


def test_quote_validity_migration_metadata_and_loss_guard(client, cooperation, database):
    from alembic import command
    from test_multi_cooperation import migration_config
    c = cooperation
    submitted(client, c)
    with database.engine.begin() as conn:
        column = next(c for c in inspect(conn).get_columns('cooperation_quotes') if c['name'] == 'valid_until')
        assert column['nullable'] and column['type'].timezone and column['default'] is None
        config = migration_config(conn)
        with pytest.raises(RuntimeError, match='validity|expiry'), conn.begin_nested():
            command.downgrade(config, '0030_public_profiles_categories')
        conn.execute(text('UPDATE cooperation_quotes SET valid_until=NULL'))
        command.downgrade(config, '0030_public_profiles_categories')
        command.upgrade(config, '0031_quote_validity')
        assert conn.scalar(text('SELECT valid_until FROM cooperation_quotes')) is None


def test_expired_quote_todo_moves_to_creator_revision_without_history_write(client, cooperation, database):
    c = cooperation
    submitted(client, c)
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/todos?category=quotation'))['total'] == 1
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperation_quotes SET valid_until=now()-interval '1 second'"))
        before = conn.scalar(text('SELECT count(*) FROM audit_events'))
    assert ok(client.get(c['bw'] + '/inbox/todos?category=quotation'))['total'] == 0
    auth(client, c['ct'])
    todos = ok(client.get(c['cw'] + '/inbox/todos?category=quotation'))['items']
    assert any('过期' in str(t) and '修订' in str(t) for t in todos)
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM audit_events')) == before


@pytest.mark.parametrize('entry', ['service', 'demand'])
@pytest.mark.parametrize('include_option', [True, False])
def test_e_f_entries_use_same_quote_confirmation_and_package_price_cannot_overwrite_agreement(client, market, entry, database, include_option):
    m = market
    if entry == 'service':
        service_payload = payload()
        service_payload['options'] = [{'key': 'rush', 'label': 'Rush service', 'amount_minor': 500}]
        path, service = listing(client, m, payload=service_payload)
        service = publish(client, path, service)
        auth(client, m['bt'])
        root = m['bw'] + '/marketplace/consultations'
        source = ok(client.post(root, json=dict(service_id=service['id'], service_version=service['published_version'], brand_id=m['brand']['id'], title='G negotiated service', requirements='Agreed scope', due_date='2028-03-31', option_keys=['rush'], request_id=str(uuid4()))), 201)
        bp = m['bw'] + '/brand/briefs/' + source['brief_id']
        brief = ok(client.get(bp))
        brief = ok(client.patch(bp, json={'version': brief['version'], 'status': 'ready'}))
    else:
        brief = ready_brief(client, m)
        path, demand = listing(client, m, 'demand', brief_id=brief['id'])
        demand = publish(client, path, demand)
        auth(client, m['ct'])
        source = ok(client.post(m['cw'] + '/marketplace/applications', json={'listing_id': demand['id'], 'listing_version': demand['published_version'], 'message': 'G application', 'quantity': 3}), 201)
        root = m['bw'] + '/marketplace/applications'
    auth(client, m['bt'])
    source = ok(client.post(root + '/' + source['id'] + '/invite', json={'version': source['version'], 'brief_version': brief['version']}))
    row = ok(client.get(m['bw'] + '/cooperations/' + source['cooperation_id']))
    c = {**m, 'row': row, 'brief': brief}
    if entry == 'service':
        row = accepted(client, c)
        shared = row['shared_brief']['service_source']
        assert shared['selected_options'] == [{'key': 'rush', 'title': 'Rush service', 'amount_minor': 500}]
        assert set(shared) == {'listing_id', 'version', 'title', 'base_amount_minor', 'selected_options'}
        incomplete = draft(client, c)
        error(action(client, c, '/quotes/' + incomplete['quotes'][-1]['id'] + '/submit'), 409, 'quote_source_items_incomplete')
        lines = priced_lines()
        lines[1]['source_option_key'] = 'rush'
        if not include_option:
            lines[1]['selected'] = False
            lines[0]['unit_amount_minor'] = 6000
        row = draft(client, c, line_items=lines)
        row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
        import json
        with database.engine.begin() as conn:
            conn.execute(text('UPDATE cooperation_quotes SET line_items=CAST(:items AS jsonb)'), {'items': json.dumps([{**item, 'source_option_key': None} for item in lines])})
        error(confirm(client, c, row), 409, 'quote_source_items_incomplete')
        with database.engine.begin() as conn:
            conn.execute(text('UPDATE cooperation_quotes SET line_items=CAST(:items AS jsonb)'), {'items': json.dumps(lines)})
    else:
        row = submitted(client, c)
    result = ok(confirm(client, c, row))
    assert result['status'] == 'confirmed'
    project_path = m['bw'] + '/brand/projects/' + result['project_id']
    project = ok(client.get(project_path))
    assert project['scope_snapshot']['external_quote']['amount_minor'] == 12000
    if entry == 'service':
        assert project['scope_snapshot']['external_quote']['line_items'] == lines
        assert project['scope_snapshot']['service_source'] == shared
    if entry == 'service':
        auth(client, m['ct'])
        changed = payload()
        changed['amount_minor'] = 99999
        service = ok(client.patch(path, json={'version': service['version'], 'payload': changed}))
        publish(client, path, service)
        auth(client, m['bt'])
        assert ok(client.get(project_path))['scope_snapshot'] == project['scope_snapshot']
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_projects')) == 1


def test_two_independent_creators_get_two_orders(client, multi, register, database):
    a, b = invite(client, multi, register, 'PackageGA'), invite(client, multi, register, 'PackageGB')
    qa, qb = quote(client, a, 2), quote(client, b, 3)
    pa = ok(confirm(client, a, qa))['project_id']
    pb = ok(confirm(client, b, qb))['project_id']
    assert pa != pb
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_projects')) == 2
        assert conn.scalar(text('SELECT sum(quantity) FROM order_allocations')) == 5
