"""Resolve a reproducible dependency constraints file without installing packages."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile


def main():
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix="bcp-resolve-", dir=root) as temp:
        report = Path(temp) / "report.json"
        subprocess.run([sys.executable, "-m", "pip", "install", "--dry-run", "--ignore-installed", "--report", str(report), ".[test]"], cwd=root, check=True)
        data = json.loads(report.read_text(encoding="utf-8"))
    import platform
    lines = [f"# Generated for Python 3.12 on {platform.system() or 'unknown'}; regenerate on platform/version changes.", "# python scripts/lock_dependencies.py; does not install into the environment."]
    lines.extend(sorted(f"{item['metadata']['name']}=={item['metadata']['version']}" for item in data["install"] if item["metadata"]["name"] != "brand-content-api"))
    (root / "requirements.lock").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
