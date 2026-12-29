"""Strict Q5 model output parsing and J-page block validation."""
from __future__ import annotations

import json
import re

from app import page_schemas as schemas


class GenerationOutputError(ValueError):
    pass


_FENCE = re.compile(r'```(?:json)?[ \t]*\n?(.*?)\n?```[ \t]*\Z', re.IGNORECASE | re.DOTALL)


def _as_block(value):
    if hasattr(value, 'model_dump'):
        value = value.model_dump(mode='json')
    try:
        content = schemas.PageContent.model_validate({'title': '建议', 'blocks': [value]})
    except Exception:
        raise GenerationOutputError('invalid_generated_block') from None
    return content.blocks[0]


def parse_generated_block(text, original):
    if not isinstance(text, str) or len(text) > 65_536:
        raise GenerationOutputError('invalid_generated_text')
    raw = text.strip()
    fenced = _FENCE.fullmatch(raw)
    if fenced:
        raw = fenced.group(1).strip()
    if not raw or raw.startswith('```'):
        raise GenerationOutputError('invalid_generated_json')
    try:
        candidate = json.loads(raw)
    except Exception:
        raise GenerationOutputError('invalid_generated_json') from None
    if not isinstance(candidate, dict):
        raise GenerationOutputError('invalid_generated_json')
    source = _as_block(original)
    result = _as_block(candidate)
    if result.id != source.id or result.type != source.type:
        raise GenerationOutputError('generated_block_identity_changed')
    if source.type == 'image':
        if result.type != 'image' or result.kind != source.kind or result.media_id != source.media_id:
            raise GenerationOutputError('generated_image_selection_changed')
    return result
