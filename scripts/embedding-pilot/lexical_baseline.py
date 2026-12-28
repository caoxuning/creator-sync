"""Offline equivalent of the Q1 lexical scoring rules, used only for the Q2 pilot.

The tokenizer, chunking constants and overlap-ratio scoring mirror
apps/api/app/services/task_evidence.py as of 2026-12-27. This module never
writes to the business database.
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Iterable

MAX_CANDIDATES = 128
MAX_TEXT = 2000
TEXT_OVERLAP = 200
MAX_TITLE = 120


def tokens(value: str) -> set[str]:
    """Exact copy of Q1 task_evidence.tokens (kept in parity test)."""
    result = set()
    for word in re.findall(r"[\u3400-\u9fff]+|[a-z0-9]+", value.casefold()):
        if "\u3400" <= word[0] <= "\u9fff":
            result.update(word)
            result.update(word[i:i + 2] for i in range(len(word) - 1))
        else:
            result.add(word)
    return result


def chunk_bounds(text: str) -> list[tuple[int, int]]:
    """Return the (start, end) bounds produced by Q1's 2000/200 chunk loop."""
    if not text:
        return []
    bounds: list[tuple[int, int]] = []
    for start in range(0, len(text), MAX_TEXT - TEXT_OVERLAP):
        bounds.append((start, min(start + MAX_TEXT, len(text))))
        if start + MAX_TEXT >= len(text):
            break
    return bounds


def chunk_text(text: str) -> list[str]:
    return [text[start:end] for start, end in chunk_bounds(text)]


def image_candidates(paths: Iterable[str | Path]) -> list[dict[str, Any]]:
    """Q1-style image candidates: only the filename is searchable text.

    Q1 uses opaque media ids such as ``image.shared.<uuid>``; the pilot uses a
    deterministic filename-based id purely for reproducible tie-breaking.
    """
    items: list[dict[str, Any]] = []
    for raw_path in sorted(paths, key=lambda value: Path(value).name):
        if len(items) >= MAX_CANDIDATES:
            break
        name = Path(raw_path).name
        items.append({
            "id": f"image.pilot.{name}",
            "text": name,
            "title": name[:MAX_TITLE],
            "kind": "image",
        })
    return sorted(items, key=lambda item: str(item["id"]))


def _overlap_score(query_tokens: set[str], text: str) -> float:
    if not query_tokens:
        return 0.0
    overlap = query_tokens & tokens(text)
    return round(len(overlap) / len(query_tokens), 6) if overlap else 0.0


def q1_search(query: str, items: Iterable[dict[str, Any]], limit: int = 15) -> dict[str, Any]:
    """Faithful offline Q1 ranking for a non-empty query (zero-score items omitted)."""
    cleaned = (query or "").strip()
    query_tokens = tokens(cleaned)
    ordered = sorted(items, key=lambda item: str(item["id"]))
    ranked: list[dict[str, Any]] = []
    if cleaned:
        for item in ordered:
            overlap = query_tokens & tokens(str(item["text"]))
            if not overlap:
                continue
            ranked.append({
                "id": item["id"],
                "text": item["text"],
                "score": round(len(overlap) / len(query_tokens), 6),
            })
        ranked.sort(key=lambda row: (-row["score"], str(row["id"])))
    else:
        for item in ordered:
            ranked.append({"id": item["id"], "text": item["text"], "score": 0.0})
    total = len(ranked)
    sliced = ranked[:max(0, limit)]
    for rank, row in enumerate(sliced, 1):
        row["rank"] = rank
    return {"query": cleaned, "query_tokens": sorted(query_tokens), "total": total, "items": sliced}


def zero_filled_ranking(query: str, items: Iterable[dict[str, Any]], limit: int = 15) -> list[dict[str, Any]]:
    """Return all items with raw Q1 scores (0.0 for no overlap) for the comparison table."""
    cleaned = (query or "").strip()
    query_tokens = tokens(cleaned)
    rows: list[dict[str, Any]] = []
    for item in sorted(items, key=lambda value: str(value["id"])):
        score = _overlap_score(query_tokens, str(item["text"]))
        would_return = bool(score > 0.0) if cleaned else True
        rows.append({
            "id": item["id"],
            "text": item["text"],
            "score": score,
            "q1_would_return": would_return,
        })
    rows.sort(key=lambda row: (-row["score"], str(row["id"])))
    sliced = rows[:max(0, limit)]
    for rank, row in enumerate(sliced, 1):
        row["rank"] = rank
    return sliced
