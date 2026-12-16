import re
from pathlib import Path, PurePosixPath

import pytest


def test_image_layout_supports_settings_and_still_rejects_web_storage(monkeypatch, tmp_path):
    from app import config

    root = Path(__file__).resolve().parents[3]
    source = (root / 'infra/api.Dockerfile').read_text()
    workdir = re.findall(r'^WORKDIR (.+)$', source, flags=re.MULTILINE)[-1]
    container_file = PurePosixPath(workdir) / 'app/config.py'
    deployed_file = Path(tmp_path.anchor).joinpath(*container_file.parts[1:])
    monkeypatch.setattr(config, '__file__', str(deployed_file))
    settings = config.Settings(catalog_storage_dir=tmp_path / 'private-media')
    assert settings.catalog_storage_dir == (tmp_path / 'private-media').resolve()
    web = deployed_file.parents[3] / 'apps/web'
    with pytest.raises(ValueError, match='outside web'):
        config.Settings(catalog_storage_dir=web / 'uploads')
