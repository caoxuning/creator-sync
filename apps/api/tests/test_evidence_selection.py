"""Pure Q4 contract: budgeted coverage selection and near-duplicate display merge."""
import json
from pathlib import Path

import pytest

from app.evidence_schemas import EvidenceItem
from app.services import evidence_selection as selection
from app.services.task_evidence import tokens as evidence_tokens


def item(identifier, text, score=1.0, *, kind='text', media_id=None, media_kind=None):
    return EvidenceItem(id=identifier, kind=kind, title=identifier, text=text, source_version=1,
                        media_id=media_id, media_kind=media_kind, score=score)


def words(value):
    return set(value.split())


def test_estimate_tokens_is_deterministic_and_counts_cjk_and_latin():
    assert selection.estimate_tokens('') == 0
    assert selection.estimate_tokens('   ') == 0
    assert selection.estimate_tokens('暖光照明') == 4
    assert selection.estimate_tokens('warm lighting') == 1 + 2
    assert selection.estimate_tokens('abcdefgh') == 2
    assert selection.estimate_tokens('桌灯 abc 12345') == 2 + 1 + 2


def test_near_duplicates_merge_display_only_and_keep_first_ranked():
    first = item('first', 'same text', score=0.9)
    second = item('second', 'same text', score=0.8)
    third = item('third', 'different', score=0.7)
    vectors = {'first': [1.0, 0.0], 'second': [1.0, 0.0], 'third': [-1.0, 0.0]}
    content = {'first': 'digest-a', 'second': 'digest-a', 'third': 'digest-b'}
    merged, count = selection.merge_near_duplicates([first, second, third], vectors_by_id=vectors,
                                                    content_keys=content, threshold=0.97)
    assert [entry.id for entry in merged] == ['first', 'third']
    assert merged[0].merged_ids == ['second'] and merged[0].duplicate_count == 1
    assert merged[1].merged_ids == [] and merged[1].duplicate_count == 0
    assert count == 1
    assert first.merged_ids == [] and second.merged_ids == []


def test_near_duplicates_use_vector_threshold_and_only_merge_when_both_known():
    first = item('first', 'alpha', score=0.9)
    near = item('near', 'beta', score=0.8)
    far = item('far', 'gamma', score=0.7)
    vectors = {'first': [1.0, 0.0], 'near': [0.99, 0.1410673598], 'far': [0.0, 1.0]}
    merged, count = selection.merge_near_duplicates([first, near, far], vectors_by_id=vectors,
                                                    content_keys={}, threshold=0.97)
    assert [entry.id for entry in merged] == ['first', 'far']
    assert merged[0].merged_ids == ['near'] and count == 1
    # Missing content key/vector never collapses distinct authorized candidates.
    kept, zero = selection.merge_near_duplicates([first, near], vectors_by_id={}, content_keys={}, threshold=0.0)
    assert [entry.id for entry in kept] == ['first', 'near'] and zero == 0
    # A known vector on one side cannot compare against an unknown primary vector or mismatched dimensions.
    kept, zero = selection.merge_near_duplicates([first, near], vectors_by_id={'near': [1.0, 0.0]},
                                                 content_keys={}, threshold=0.0)
    assert [entry.id for entry in kept] == ['first', 'near'] and zero == 0
    kept, zero = selection.merge_near_duplicates([first, near], vectors_by_id={'first': [1.0, 0.0], 'near': [1.0, 0.0, 0.0]},
                                                 content_keys={}, threshold=0.0)
    assert [entry.id for entry in kept] == ['first', 'near'] and zero == 0


def test_selection_maximizes_requirement_coverage_within_budget_and_never_slices_tail():
    requirement = 'ee ff'
    first = item('a', 'aa bb', score=0.95)
    second = item('b', 'cc dd', score=0.9)
    tail_text = 'ee ff ' + 'z' * 20
    tail = item('tail', tail_text, score=0.5)
    chosen, used = selection.select_items([first, second, tail], requirement_texts=[requirement],
                                          token_budget=8, limit=10, tokenize=words, empty_query=False)
    assert [entry.id for entry in chosen] == ['tail']
    assert used == 7
    tail_out = chosen[0]
    assert tail_out.text == tail_text and tail_out.selection_reason == 'requirement_coverage'
    assert all(entry.text == original.text for entry in chosen for original in (first, second, tail) if original.id == entry.id)


def test_selection_skips_oversized_item_whole_and_reports_low_budget_honestly():
    oversized = item('big', 'alpha ' + 'x' * 200, score=10.0)
    small = item('small', 'alpha', score=0.1)
    chosen, used = selection.select_items([oversized, small], requirement_texts=['alpha'],
                                          token_budget=3, limit=10, tokenize=words, empty_query=False)
    assert [entry.id for entry in chosen] == ['small'] and used == 2
    assert chosen[0].text == 'alpha' and chosen[0].selection_reason == 'requirement_coverage'
    none, zero = selection.select_items([oversized], requirement_texts=['alpha'],
                                        token_budget=3, limit=10, tokenize=words, empty_query=False)
    assert none == [] and zero == 0


def test_selection_empty_query_preserves_baseline_order_and_respects_budget_and_limit():
    rows = [item('b', 'one two', score=0.0), item('a', 'three', score=0.0), item('c', 'four', score=0.0)]
    chosen, used = selection.select_items(rows, requirement_texts=[], token_budget=10, limit=2,
                                          tokenize=words, empty_query=True)
    assert [entry.id for entry in chosen] == ['b', 'a']
    assert all(entry.selection_reason == 'baseline' for entry in chosen)
    assert used == 4


def test_selection_rejects_invalid_budget_or_limit():
    for kwargs in ({'token_budget': 0, 'limit': 1}, {'token_budget': 10, 'limit': 0}):
        with pytest.raises(ValueError):
            selection.select_items([], requirement_texts=[], tokenize=words, empty_query=False, **kwargs)


def test_fixed_dev_dataset_selection_covers_requirements_without_truncation():
    root = Path(__file__).resolve().parents[3]
    dataset = json.loads((root / 'scripts/embedding-pilot/evaluation/dataset.json').read_text(encoding='utf-8'))
    assert dataset['schema_version'] == 'q3-q4-eval-v1'
    dev, test = dataset['splits']['dev'], dataset['splits']['test']
    assert len(dev) == 10 and len(test) == 20
    assert not ({task['id'] for task in dev} & {task['id'] for task in test})
    coverage_ratios = []
    for task in dev:
        items = [EvidenceItem(id=doc['id'], kind=doc['kind'], title=doc['title'], text=doc['text'], source_version=1,
                              media_id=None, media_kind=None, score=0.0) for doc in task['documents']]
        requirement_texts = [task['title'], task['specification'], task.get('shared_requirements', '')]
        requirement_tokens = set().union(*(evidence_tokens(text) for text in requirement_texts if text))
        assert requirement_tokens
        for query in task['queries']:
            query_tokens = evidence_tokens(query['q'])
            assert query_tokens
            scored = []
            for original in items:
                entry = original.model_copy(deep=True)
                entry.lexical_score = len(query_tokens & evidence_tokens(entry.text)) / len(query_tokens)
                entry.score = entry.lexical_score
                if entry.lexical_score > 0:
                    scored.append(entry)
            deduped, _ = selection.merge_near_duplicates(
                scored, content_keys={entry.id: entry.text for entry in scored if entry.kind == 'text'})
            chosen, used = selection.select_items(
                deduped, requirement_texts=requirement_texts, token_budget=task['token_budget'],
                limit=task['limit'], tokenize=evidence_tokens, empty_query=False)
            assert len(chosen) <= task['limit'] and used <= task['token_budget']
            assert used == sum(entry.estimated_tokens for entry in chosen)
            assert all(entry.text in {original.text for original in items} for entry in chosen)
            assert all(entry.estimated_tokens == selection.estimate_tokens(entry.text) for entry in chosen)

            def covered(rows):
                found = set()
                for row in rows:
                    found.update(evidence_tokens(row.text) & requirement_tokens)
                return len(found) / len(requirement_tokens)

            selected_coverage = covered(chosen)
            naive_coverage = covered(sorted(deduped, key=lambda entry: (-entry.score, entry.id))[:task['limit']])
            assert selected_coverage >= naive_coverage - 1e-9
            coverage_ratios.append(selected_coverage)
    # Honest baseline for the same lexical inclusion rule as production (lexical > 0):
    # dev min 0.727273 / mean 0.761197, matching q3-q4-eval-dev.json.
    assert min(coverage_ratios) >= 0.72
    assert sum(coverage_ratios) / len(coverage_ratios) >= 0.76
