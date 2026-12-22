import re
import stat
import sys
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


@pytest.mark.skipif(sys.platform == 'win32', reason='POSIX bind-mount permissions differ on Windows')
def test_posix_db_init_script_is_readable_and_executable_by_container_postgres():
    root = Path(__file__).resolve().parents[3]
    mode = (root / 'infra/init-db.sh').stat().st_mode

    assert mode & stat.S_IROTH, 'init-db.sh must be readable by the container postgres user'
    assert mode & stat.S_IXOTH, 'init-db.sh must be executable by the container postgres user'
