"""M acceptance on disposable PostgreSQL schemas, never public data."""
import csv
import io
import pytest
from test_catalog import catalog, ok
from test_brand import brand_api, project_api
from test_cooperations import cooperation
from test_creator_production import production
from test_finance import ledger, entry, settlement
from test_finance import (
    test_budget_and_fixed_dto as test_M_budget,
    test_exact_money as test_M_reject_inexact_money,
    test_settle_void_replay_and_summary as test_M_void_replay,
    test_brand_roles as test_M_brand_cost_roles,
    test_creator_roles as test_M_creator_cost_roles,
    test_bilateral_ledgers_are_private_and_archived_writable as test_M_bilateral_costs,
    test_concurrent_settlements_serialize as test_M_concurrent_no_overpayment,
    test_csv_safe_and_quoted as test_M_csv,
)
from test_finance_evidence import (
    test_receipt_roles as test_M_receipt_roles,
    test_receipt_void_replay_identity_and_scope as test_M_receipt_replay,
    test_bilateral_direction_and_separate_sources as test_M_bilateral_change,
    test_internal_change_import as test_M_internal_change,
    test_receipt_cross_party_and_settlement_scope as test_M_receipt_private,
    test_concurrent_same_source_only_one_link as test_M_change_concurrent,
)


@pytest.mark.parametrize('kind', ['receivable', 'payable'])
def test_M_exact_partial_twice_export_and_void(client, ledger, database, kind):
    from sqlalchemy import text
    f, p = ledger
    body = entry(kind=kind, amount_minor=10001, category='outsourcing')
    current = ok(client.post(p + '/entries', json=body), 201)
    e = current['entries'][0]
    ep = f + '/entries/' + e['id']
    for amount, expected in [(3333, 6668), (6668, 0)]:
        payload = settlement(e['version'], amount_minor=amount)
        current = ok(client.post(ep + '/settlements', json=payload), 201)
        assert ok(client.post(ep + '/settlements', json=payload), 201) == current
        e = current['entries'][0]
        assert e['remaining_minor'] == expected
    key = 'received_minor' if kind == 'receivable' else 'paid_minor'
    assert current['summary'][key] == 10001
    rows = list(csv.DictReader(io.StringIO(client.get(p + '/export').content.decode('utf-8-sig'))))
    assert rows and '10001' in str(rows) and '3333' in str(rows) and '6668' in str(rows)
    for s in e['settlements']:
        current = ok(client.post(ep + '/settlements/' + s['id'] + '/void',
            json={'entry_version': current['entries'][0]['version'], 'reason': 'Acceptance reversal'}))
    current = ok(client.post(ep + '/void', json={
        'entry_version': current['entries'][0]['version'], 'reason': 'Acceptance reversal'}))
    assert current['summary'][key] == 0
    assert current['summary']['receivable_minor' if kind == 'receivable' else 'payable_minor'] == 0
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM finance_entries')) == 1
        assert conn.scalar(text('SELECT count(*) FROM finance_settlements')) == 2
