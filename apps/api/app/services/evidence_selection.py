"""Q4 pure retrieval quality layer: budgeted coverage selection and near-duplicate display merge."""
import math
import re
from typing import Callable

from app.evidence_schemas import EvidenceItem

DEFAULT_TOKEN_BUDGET = 64000
MIN_TOKEN_BUDGET = 500
MAX_TOKEN_BUDGET = 100000
DEFAULT_NEAR_DUPLICATE_SIMILARITY = 0.97

_CJK = '\u3400-\u9fff'


def estimate_tokens(text: str) -> int:
    if not text or not text.strip():
        return 0
    cjk = sum(1 for char in text if '\u3400' <= char <= '\u9fff')
    latin = sum(max(1, (len(word) + 3) // 4) for word in re.findall(r'[A-Za-z0-9]+', text))
    return max(1, cjk + latin)


def cosine_similarity(left: list[float] | None, right: list[float] | None) -> float:
    if not left or not right or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(a * a for a in left))
    right_norm = math.sqrt(sum(b * b for b in right))
    if not math.isfinite(left_norm) or not math.isfinite(right_norm) or left_norm == 0 or right_norm == 0:
        return 0.0
    value = dot / (left_norm * right_norm)
    return value if math.isfinite(value) else 0.0


def merge_near_duplicates(items: list[EvidenceItem], *, vectors_by_id: dict[str, list[float] | None] | None = None,
                          content_keys: dict[str, str | None] | None = None,
                          threshold: float = DEFAULT_NEAR_DUPLICATE_SIMILARITY) -> tuple[list[EvidenceItem], int]:
    """Merge only display duplicates after authorization; the input items are not mutated."""
    vectors_by_id = vectors_by_id or {}
    content_keys = content_keys or {}
    primaries: list[EvidenceItem] = []
    for item in items:
        key = content_keys.get(item.id)
        vector = vectors_by_id.get(item.id)
        target = None
        for primary in primaries:
            primary_key = content_keys.get(primary.id)
            if key is not None and primary_key is not None and key == primary_key:
                target = primary
                break
            primary_vector = vectors_by_id.get(primary.id)
            if (vector is not None and primary_vector is not None and len(vector) == len(primary_vector)
                    and len(vector) > 0 and cosine_similarity(vector, primary_vector) >= threshold):
                target = primary
                break
        if target is None:
            copy = item.model_copy(deep=True)
            copy.merged_ids = []
            copy.duplicate_count = 0
            primaries.append(copy)
        else:
            target.merged_ids.append(item.id)
            target.duplicate_count = len(target.merged_ids)
    return primaries, sum(len(primary.merged_ids) for primary in primaries)


def select_items(items: list[EvidenceItem], *, requirement_texts: list[str], token_budget: int, limit: int,
                 tokenize: Callable[[str], set[str]], empty_query: bool) -> tuple[list[EvidenceItem], int]:
    if type(token_budget) is not int or not 1 <= token_budget <= MAX_TOKEN_BUDGET:
        raise ValueError('invalid_token_budget')
    if type(limit) is not int or not 1 <= limit <= 30:
        raise ValueError('invalid_limit')
    remaining = [item.model_copy(deep=True) for item in items]
    for item in remaining:
        item.estimated_tokens = estimate_tokens(item.text)
    selected: list[EvidenceItem] = []
    used = 0
    if empty_query:
        for item in remaining:
            if len(selected) >= limit:
                break
            if used + item.estimated_tokens > token_budget:
                continue
            item.selection_reason = 'baseline'
            selected.append(item)
            used += item.estimated_tokens
        return selected, used

    requirement_tokens: set[str] = set()
    for text in requirement_texts:
        if text:
            requirement_tokens.update(tokenize(text))
    item_tokens = {item.id: tokenize(item.text) for item in remaining}
    covered: set[str] = set()
    while remaining and len(selected) < limit:
        best = None
        best_key = None
        for index, item in enumerate(remaining):
            cost = item.estimated_tokens
            if used + cost > token_budget:
                continue
            gain = len(item_tokens[item.id] & (requirement_tokens - covered))
            key = (gain, item.score, -cost, -index)
            if best_key is None or key > best_key:
                best_key = key
                best = (index, item, gain)
        if best is None:
            break
        index, item, gain = best
        remaining.pop(index)
        item.selection_reason = 'requirement_coverage' if gain > 0 else 'relevance'
        selected.append(item)
        used += item.estimated_tokens
        covered.update(item_tokens[item.id] & requirement_tokens)
    return selected, used
