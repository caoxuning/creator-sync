import json
from pathlib import Path

from app.main import create_app


def main():
    destination = Path(__file__).resolve().parents[1] / "openapi.json"
    destination.write_text(json.dumps(create_app().openapi(), ensure_ascii=True, indent=2) + "\n", encoding="utf-8")
    print(f"OpenAPI exported: {destination}")


if __name__ == "__main__":
    main()
