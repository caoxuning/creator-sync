from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from test_brand import brand_api, brief_data, partner_data
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload


def test_creator_profile_endpoint_exists_on_real_pg(client, register):
    register('profile@example.com')
    workspace = ok(client.post('/api/v1/workspaces', json={'name': 'Studio', 'kind': 'creator'}))
    response = client.get('/api/v1/workspaces/' + workspace['id'] + '/creator-profile')
    assert response.status_code == 200, response.text
    assert response.json()['version'] == 1


@pytest.fixture
def cooperation(client, brand_api, register):
    base, cb, brand, product, sku, owner, brand_token = brand_api
    images = [ok(upload(client, cb, brand), 201) for _ in range(2)]
    partner = ok(client.post(base + '/partners', json=partner_data(email='contact@example.com')), 201)
    brief = ok(client.post(base + '/briefs', json=brief_data(brand, product_id=product['id'], sku_id=sku['id'], reference_media_ids=[i['id'] for i in images])), 201)
    bp = base + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': 1, 'status': 'ready'}))
    creator, creator_token = register('creator@example.com', 'Creator')
    ws = ok(client.post('/api/v1/workspaces', json={'name': 'Creator Studio', 'kind': 'creator'}))
    cw = '/api/v1/workspaces/' + ws['id']
    bw = base.removesuffix('/brand')
    auth(client, brand_token)
    data = {'brief_id': brief['id'], 'partner_id': partner['id'], 'creator_workspace_id': ws['id'], 'brief_version': brief['version'], 'share_product_facts': False, 'shared_media_ids': [images[0]['id']]}
    row = ok(client.post(bw + '/cooperations', json=data), 201)
    return {'bw': bw, 'cw': cw, 'base': base, 'cb': cb, 'bp': bp, 'brief': brief, 'partner': partner, 'images': images, 'data': data, 'row': row, 'bt': brand_token, 'ct': creator_token, 'creator': creator}


def action(client, c, suffix, *, token=None, **data):
    auth(client, token or c['ct'])
    side = c['bw'] if (token or c['ct']) == c['bt'] else c['cw']
    row = ok(client.get(side + '/cooperations/' + c['row']['id']))
    return client.post(side + '/cooperations/' + row['id'] + suffix, json={'version': row['version'], **data})


def accepted(client, c):
    return ok(action(client, c, '/respond', decision='accepted'))


def draft(client, c, **changes):
    return ok(action(client, c, '/quotes', amount_minor=12000, due_date='2028-03-31', scope='Three photographs', revision_limit=2, notes='Plan', **changes))


def submitted(client, c):
    accepted(client, c)
    row = draft(client, c)
    return ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))


def confirm(client, c, row=None, **overrides):
    auth(client, c['bt'])
    row = row or ok(client.get(c['bw'] + '/cooperations/' + c['row']['id']))
    quote = row['quotes'][-1]
    return action(client, c, '/quotes/' + quote['id'] + '/confirm', token=c['bt'], brief_version=c['brief']['version'], quote_version=quote['version'], **overrides)


def test_contract_snapshot_profile_and_real_workspace_link(client, cooperation, database):
    c = cooperation
    row = c['row']
    assert set(row) == {'id', 'brand_workspace_id', 'creator_workspace_id', 'partner_id', 'brief_id', 'brand_name', 'creator_name', 'title', 'status', 'version', 'brief_version', 'expires_at', 'created_at', 'updated_at', 'shared_brief', 'shared_media', 'profile', 'quotes', 'events', 'project_id', 'project_status'}
    assert row['status'] == 'pending' and row['version'] == 1
    assert set(row['shared_media'][0]) == {'id', 'filename', 'width', 'height', 'mime_type'}
    assert set(row['shared_brief']) == {'title', 'objective', 'audience', 'requirements', 'channel', 'content_type', 'quantity', 'due_date', 'budget_minor', 'product_facts', 'service_source'}
    assert row['shared_brief']['product_facts'] is None
    assert 'Private' not in str(row) and 'storage_key' not in str(row)
    assert set(row['events'][0]) == {'id', 'action', 'actor_name', 'created_at'}
    assert ok(client.get(c['base'] + '/partners'))['items'][0]['creator_workspace_id'] is None
    auth(client, c['ct'])
    profile = ok(client.get(c['cw'] + '/creator-profile'))
    assert profile == {'workspace_id': c['data']['creator_workspace_id'], 'name': 'Creator Studio', 'bio': '', 'specialty': '', 'contact_email': None, 'version': 1}
    profile = ok(client.put(c['cw'] + '/creator-profile', json={'version': 1, 'bio': 'Studio', 'specialty': 'Images', 'contact_email': 'studio@example.com'}))
    assert profile['version'] == 2
    accepted(client, c)
    assert len(ok(client.get(c['cw'] + '/members'))['items']) == 1
    auth(client, c['bt'])
    partner = ok(client.get(c['base'] + '/partners'))['items'][0]
    assert partner['creator_workspace_id'] == c['data']['creator_workspace_id']
    assert partner['email'] == 'contact@example.com' and partner['name'] == 'Studio'
    error(client.put(c['cw'] + '/creator-profile', json={'version': 2, 'bio': 'Forged'}), 404, 'workspace_not_found')
    with database.sessions() as db:
        from app.models import AuditEvent
        assert all(set(e.details) <= {'cooperation_id', 'quote_id', 'project_id', 'creator_workspace_id'} for e in db.scalars(select(AuditEvent).where(AuditEvent.action.like('cooperation.%'))))


def test_brief_filter_is_scoped_and_really_paginated(client, cooperation):
    c = cooperation
    auth(client, c['bt'])
    base = c['bw'] + '/cooperations'
    assert ok(client.get(base, params={'brief_id': c['brief']['id'], 'limit': 1}))['total'] == 1
    assert ok(client.get(base, params={'brief_id': c['brief']['id'], 'offset': 1})) == {'items': [], 'total': 1}
    assert client.get(base, params={'brief_id': str(uuid4())}).status_code == 404
    auth(client, c['ct'])
    assert client.get(c['cw'] + '/cooperations', params={'brief_id': c['brief']['id']}).status_code == 404


def test_quote_versions_confirmation_atomic_mapping_and_single_sided_guards(client, cooperation, database):
    c = cooperation
    row = submitted(client, c)
    quote = row['quotes'][-1]
    assert set(quote) == {'id', 'sequence', 'version', 'status', 'amount_minor', 'quantity', 'due_date', 'scope', 'revision_limit', 'notes', 'comment', 'created_by_name', 'submitted_at', 'valid_until', 'line_items'}
    assert quote['quantity'] == 3
    assert quote['status'] == 'submitted'
    assert action(client, c, '/quotes', amount_minor=1, due_date='2028-03-31', scope='Change', revision_limit=0, notes='').status_code == 409
    row = ok(action(client, c, '/quotes/' + quote['id'] + '/request-changes', token=c['bt'], comment='Revise'))
    assert row['quotes'][0]['status'] == 'changes_requested'
    row = draft(client, c)
    assert len(row['quotes']) == 2 and row['quotes'][0]['amount_minor'] == 12000
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    saved_request = {'version': row['version'], 'brief_version': c['brief']['version'], 'quote_version': row['quotes'][-1]['version']}
    confirmed = ok(confirm(client, c, row))
    assert confirmed['status'] == 'confirmed' and confirmed['project_status'] == 'active'
    path = c['bw'] + '/cooperations/' + row['id'] + '/quotes/' + row['quotes'][-1]['id'] + '/confirm'
    assert ok(client.post(path, json=saved_request))['project_id'] == confirmed['project_id']
    wrong = path.replace(row['quotes'][-1]['id'], row['quotes'][0]['id'])
    assert client.post(wrong, json=saved_request).status_code == 409
    pp = c['base'] + '/projects/' + confirmed['project_id']
    project = ok(client.get(pp))
    assert project['amount_minor'] == 12000 and project['deliverables'][0]['required_quantity'] == 3
    assert client.post(pp + '/changes', json={'project_version': project['version'], 'terms_version': project['terms_version'], 'title': 'Unilateral', 'reason': 'No', 'scope': 'No', 'delta_amount_minor': 1}).status_code == 409
    assert client.post(pp + '/sources', json={'version': project['version'], 'reason': 'No', 'reference_media_ids': []}).status_code == 409
    with database.sessions() as db:
        from app.models import BrandProposal, BrandProject
        proposal = db.scalar(select(BrandProposal))
        assert len(list(db.scalars(select(BrandProject)))) == 1
        assert proposal.amount_minor == 12000
        assert client.patch(c['bp'] + '/proposals/' + str(proposal.id), json={'version': proposal.version, 'amount_minor': 1}).status_code == 409
        assert client.post(c['bp'] + '/start-project', json={'version': c['brief']['version'], 'proposal_id': str(proposal.id), 'proposal_version': proposal.version}).status_code == 409


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_creator_four_roles(client, cooperation, register, role):
    c = cooperation
    token = c['ct'] if role == 'owner' else join(client, register, c['cw'] + '/catalog', c['ct'], role, role + '@example.com')[1]
    auth(client, token)
    path = c['cw'] + '/cooperations/' + c['row']['id']
    ok(client.get(path))
    response = client.post(path + '/respond', json={'version': 1, 'decision': 'accepted'})
    assert response.status_code == (200 if role in {'owner', 'admin'} else 403)
    if role not in {'owner', 'admin'}:
        accepted(client, c)
    row = draft(client, c)
    auth(client, token)
    response = client.post(path + '/quotes', json={'version': row['version'], 'amount_minor': 200, 'due_date': '2028-03-31', 'scope': 'Valid scope', 'revision_limit': 0, 'notes': ''})
    assert response.status_code == (403 if role == 'viewer' else 200)
    row = ok(client.get(path))
    response = client.post(path + '/quotes/' + row['quotes'][-1]['id'] + '/submit', json={'version': row['version']})
    assert response.status_code == (200 if role in {'owner', 'admin'} else 403)
    assert client.put(c['cw'] + '/creator-profile', json={'version': 1, 'bio': 'Updated'}).status_code == (200 if role in {'owner', 'admin'} else 403)


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_brand_four_roles(client, cooperation, register, role):
    c = cooperation
    token = c['bt'] if role == 'owner' else join(client, register, c['cb'], c['bt'], role, 'brand-' + role + '@example.com')[1]
    auth(client, token)
    ok(client.get(c['bw'] + '/cooperations'))
    response = client.post(c['bw'] + '/cooperations/' + c['row']['id'] + '/revoke', json={'version': 1})
    assert response.status_code == (200 if role in {'owner', 'admin'} else 403)


def test_media_whitelist_revocation_expiry_and_unrelated_workspace(client, cooperation, register, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/cooperations/' + c['row']['id']
    assert client.get(path + '/media/' + c['images'][0]['id']).status_code == 200
    assert client.get(path + '/media/' + c['images'][1]['id']).status_code == 404
    _, other = register('outsider@example.com')
    assert client.get(path).status_code == 404
    assert client.get(path + '/media/' + c['images'][0]['id']).status_code == 404
    auth(client, c['bt'])
    ok(client.patch(c['bp'], json={'version': c['brief']['version'], 'reference_media_ids': []}))
    error(client.delete(c['cb'] + '/media/' + c['images'][0]['id']), 409, 'media_in_use')
    with database.engine.begin() as conn:
        # The invitation keeps a database FK after the mutable brief unlinks it.
        from sqlalchemy.exc import IntegrityError
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(text('DELETE FROM catalog_media WHERE id=:id'), {'id': c['images'][0]['id']})
        conn.execute(text("UPDATE cooperations SET expires_at=now()-interval '1 day' WHERE id=:id"), {'id': c['row']['id']})
    auth(client, c['ct'])
    expired = ok(client.get(path))
    assert expired['status'] == 'expired' and expired['shared_brief'] is None and expired['shared_media'] == []
    assert client.get(path + '/media/' + c['images'][0]['id']).status_code == 404


def test_brief_drift_and_legacy_start_cannot_bypass_quotes(client, cooperation):
    c = cooperation
    submitted(client, c)
    auth(client, c['bt'])
    proposal = ok(client.post(c['bp'] + '/proposals', json={'partner_id': c['partner']['id'], 'amount_minor': 1, 'due_date': '2028-03-31'}), 201)
    assert client.post(c['bp'] + '/start-project', json={'version': c['brief']['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}).status_code == 409
    ok(client.patch(c['bp'], json={'version': c['brief']['version'], 'quantity': 4}))
    assert confirm(client, c).status_code == 409
    assert ok(client.get(c['base'] + '/projects'))['total'] == 0


def test_revoke_hides_shared_snapshot_and_blocks_writes(client, cooperation):
    c = cooperation
    submitted(client, c)
    row = ok(action(client, c, '/revoke', token=c['bt']))
    assert row['status'] == 'revoked' and row['shared_brief'] is None
    auth(client, c['ct'])
    path = c['cw'] + '/cooperations/' + row['id']
    assert len(ok(client.get(path))['quotes']) == 1
    assert client.get(path + '/media/' + c['images'][0]['id']).status_code == 404
    assert action(client, c, '/quotes', amount_minor=1, due_date='2028-03-31', scope='Attempt', revision_limit=0, notes='').status_code == 409


def test_profile_email_can_be_cleared_and_conflicting_version_rejected(client, cooperation):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/creator-profile'
    ok(client.put(path, json={'version': 1, 'bio': '', 'specialty': '', 'contact_email': 'studio@example.com'}))
    assert ok(client.put(path, json={'version': 2, 'bio': '', 'specialty': '', 'contact_email': None}))['contact_email'] is None
    error(client.put(path, json={'version': 2, 'bio': 'Stale'}), 409, 'version_conflict')


def test_opt_in_product_facts_are_sanitized_and_media_remains_guarded(client, cooperation):
    c = cooperation
    ok(action(client, c, '/revoke', token=c['bt']))
    auth(client, c['bt'])
    data = {**c['data'], 'share_product_facts': True}
    row = ok(client.post(c['bw'] + '/cooperations', json=data), 201)
    facts = row['shared_brief']['product_facts']
    assert set(facts) == {'name', 'description', 'sku'}
    assert set(facts['sku']) == {'parameters'}
    assert facts['sku']['parameters'] == [{'key': 'Color', 'value': 'Black', 'unit': ''}]
    assert 'guidelines' not in str(row) and 'content_url' not in str(row) and 'storage_key' not in str(row)
    assert client.post(c['bw'] + '/cooperations', json=data).status_code == 409
    assert client.post(c['bw'] + '/cooperations', json={**data, 'shared_media_ids': [str(uuid4())]}).status_code in {409, 422}


def test_confirmed_terms_cannot_be_changed_by_preexisting_change_review(client, cooperation, database):
    c = cooperation
    row = submitted(client, c)
    confirmed = ok(confirm(client, c, row))
    pp = c['base'] + '/projects/' + confirmed['project_id']
    project = ok(client.get(pp))
    from app.models import BrandChange, BrandProject
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(project['id']))
        change = BrandChange(workspace_id=p.workspace_id, brand_id=p.brand_id, project_id=p.id, title='Legacy pending change', reason='No', scope='Unilateral', delta_amount_minor=1, base_project_version=p.version, base_terms_version=p.terms_version, created_by=UUID(c['creator']['id']))
        db.add(change)
        db.commit()
        change_id = str(change.id)
    error(client.post(pp + '/changes/' + change_id + '/review', json={'version': 1, 'decision': 'approved'}), 409, 'bilateral_change_required')
    assert ok(client.get(pp))['amount_minor'] == project['amount_minor']


def test_draft_overwrite_stale_quote_versions_and_immutable_partner_link(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    first = draft(client, c)
    updated = draft(client, c)
    assert len(updated['quotes']) == 1
    assert updated['quotes'][0]['id'] == first['quotes'][0]['id']
    assert updated['quotes'][0]['version'] == first['quotes'][0]['version'] + 1
    auth(client, c['ct'])
    path = c['cw'] + '/cooperations/' + c['row']['id']
    error(client.post(path + '/quotes/' + updated['quotes'][0]['id'] + '/submit', json={'version': first['version']}), 409, 'version_conflict')
    submitted_row = ok(client.post(path + '/quotes/' + updated['quotes'][0]['id'] + '/submit', json={'version': updated['version']}))
    auth(client, c['bt'])
    qp = c['bw'] + '/cooperations/' + c['row']['id'] + '/quotes/' + updated['quotes'][0]['id']
    error(client.post(qp + '/confirm', json={'version': submitted_row['version'], 'brief_version': c['brief']['version'], 'quote_version': updated['quotes'][0]['version']}), 409, 'quote_version_conflict')
    assert ok(client.get(c['base'] + '/projects'))['total'] == 0
    with database.engine.begin() as conn:
        from sqlalchemy.exc import IntegrityError
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(text('UPDATE brand_partners SET creator_workspace_id=NULL WHERE id=:id'), {'id': c['partner']['id']})


def test_accepted_invitation_does_not_expire_and_decline_stops_sharing(client, cooperation, database):
    c = cooperation
    accepted(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET expires_at=now()-interval '10 days' WHERE id=:id"), {'id': c['row']['id']})
    row = draft(client, c)
    assert row['status'] == 'accepted' and row['shared_media']
    ok(action(client, c, '/revoke', token=c['bt']))
    auth(client, c['bt'])
    next_row = ok(client.post(c['bw'] + '/cooperations', json=c['data']), 201)
    other = {**c, 'row': next_row}
    declined = ok(action(client, other, '/respond', decision='declined'))
    assert declined['status'] == 'declined' and declined['shared_brief'] is None and not declined['shared_media']


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_brand_manager_only_quote_review_and_confirm(client, cooperation, register, role):
    c = cooperation
    row = submitted(client, c)
    token = c['bt'] if role == 'owner' else join(client, register, c['cb'], c['bt'], role, 'review-' + role + '@example.com')[1]
    auth(client, token)
    qp = c['bw'] + '/cooperations/' + row['id'] + '/quotes/' + row['quotes'][-1]['id']
    response = client.post(qp + '/confirm', json={'version': row['version'], 'brief_version': row['brief_version'], 'quote_version': row['quotes'][-1]['version']})
    assert response.status_code == (200 if role in {'owner', 'admin'} else 403)
    if role in {'member', 'viewer'}:
        assert client.post(qp + '/request-changes', json={'version': row['version'], 'comment': 'No'}).status_code == 403
        assert client.post(c['bw'] + '/cooperations', json=c['data']).status_code == 403


@pytest.mark.parametrize('side', ['brand', 'creator'])
def test_actions_cannot_be_sent_from_the_other_side(client, cooperation, side):
    c = cooperation
    token, path = (c['bt'], c['bw']) if side == 'brand' else (c['ct'], c['cw'])
    auth(client, token)
    path += '/cooperations/' + c['row']['id']
    suffix, payload = ('/respond', {'decision': 'accepted'}) if side == 'brand' else ('/revoke', {})
    error(client.post(path + suffix, json={'version': 1, **payload}), 403, 'forbidden')


def test_expired_invitation_does_not_permanently_block_internal_recording(client, cooperation, database):
    c = cooperation
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET expires_at=now()-interval '1 day' WHERE id=:id"), {'id': c['row']['id']})
    assert action(client, c, '/respond', decision='accepted').status_code == 409
    auth(client, c['bt'])
    quote = ok(client.post(c['bp'] + '/proposals', json={'partner_id': c['partner']['id'], 'amount_minor': 100, 'due_date': '2028-03-31', 'notes': 'Internal recording only'}), 201)
    project = ok(client.post(c['bp'] + '/start-project', json={'version': c['brief']['version'], 'proposal_id': quote['id'], 'proposal_version': quote['version']}))
    assert project['amount_minor'] == 100
    assert ok(client.get(c['bw'] + '/cooperations/' + c['row']['id']))['project_id'] is None


def test_brand_never_receives_creator_drafts_in_lists_details_or_action_responses(client, cooperation):
    c = cooperation
    accepted(client, c)
    creator_view = draft(client, c)
    assert creator_view['quotes'][0]['status'] == 'draft'
    assert any(e['action'] == 'quote.saved' for e in creator_view['events'])
    auth(client, c['bt'])
    path = c['bw'] + '/cooperations/' + c['row']['id']
    for row in [ok(client.get(path)), ok(client.get(c['bw'] + '/cooperations'))['items'][0]]:
        assert row['quotes'] == []
        assert not any(e['action'] == 'quote.saved' for e in row['events'])
    revoked = ok(client.post(path + '/revoke', json={'version': creator_view['version']}))
    assert revoked['quotes'] == [] and not any(e['action'] == 'quote.saved' for e in revoked['events'])
    auth(client, c['ct'])
    assert ok(client.get(c['cw'] + '/cooperations/' + c['row']['id']))['quotes'][0]['notes'] == 'Plan'


def test_brand_sees_previous_submitted_quote_but_not_new_revision_draft(client, cooperation):
    c = cooperation
    row = submitted(client, c)
    ok(action(client, c, '/quotes/' + row['quotes'][0]['id'] + '/request-changes', token=c['bt'], comment='Revise'))
    creator_view = draft(client, c)
    assert len(creator_view['quotes']) == 2
    auth(client, c['bt'])
    row = ok(client.get(c['bw'] + '/cooperations/' + c['row']['id']))
    assert len(row['quotes']) == 1 and row['quotes'][0]['status'] == 'changes_requested'


def test_sanitized_legacy_product_parameters_allow_omitted_units(client, cooperation, database):
    c = cooperation
    ok(action(client, c, '/revoke', token=c['bt']))
    from app.models import BrandBrief
    with database.sessions() as db:
        brief = db.get(BrandBrief, UUID(c['brief']['id']))
        snapshot = dict(brief.source_snapshot)
        snapshot['sku']['parameters'][0].pop('unit', None)
        brief.source_snapshot = snapshot
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(brief, 'source_snapshot')
        db.commit()
    auth(client, c['bt'])
    row = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'share_product_facts': True}), 201)
    assert row['shared_brief']['product_facts']['sku']['parameters'][0]['unit'] == ''


@pytest.mark.parametrize('scope', ['', '   ', '\t\r\n'])
def test_quote_scope_must_contain_text(client, cooperation, scope):
    c = cooperation
    accepted(client, c)
    error(action(client, c, '/quotes', amount_minor=1, due_date='2028-03-31', scope=scope, revision_limit=0, notes=''), 422, 'invalid_input')


def test_request_changes_comment_must_contain_text(client, cooperation):
    c = cooperation
    row = submitted(client, c)
    error(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/request-changes', token=c['bt'], comment=' \t '), 422, 'invalid_input')


def test_confirmation_freezes_structured_external_terms_and_preserves_brief_baseline(client, cooperation):
    c = cooperation
    accepted(client, c)
    row = draft(client, c)
    row = ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))
    result = ok(confirm(client, c, row))
    project = ok(client.get(c['base'] + '/projects/' + result['project_id']))
    snapshot = project['scope_snapshot']
    assert snapshot['brand_workspace_id'] == c['bw'].split('/')[4]
    assert snapshot['creator_workspace_id'] == c['cw'].split('/')[4]
    assert snapshot['external_quote'] == row['quotes'][-1]
    assert snapshot['external_quote']['revision_limit'] == 2
    assert snapshot['brief']['requirements'] == c['brief']['requirements']
    assert project['current_scope'] == row['quotes'][-1]['scope']
    assert project['deliverables'][0]['content_type'] == c['brief']['content_type']
    assert project['deliverables'][0]['required_quantity'] == c['brief']['quantity']


def test_cooperation_migration_matches_metadata_without_fk_sort_cycles(database):
    import warnings
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from sqlalchemy.exc import SAWarning
    from app.models import Base
    with database.engine.begin() as conn, warnings.catch_warnings():
        warnings.simplefilter('error', SAWarning)
        assert compare_metadata(MigrationContext.configure(conn), Base.metadata) == []
