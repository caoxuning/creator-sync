"""Retry committed private-media cleanup using the normal process environment."""
import argparse
import json

from app.config import Settings
from app.db import Database
from app.services.catalog_media import retry_cleanup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=100)
    args = parser.parse_args()
    if not 1 <= args.limit <= 10000:
        parser.error("limit must be 1..10000")
    settings = Settings()
    database = Database(settings.database_url)
    try:
        with database.sessions() as db:
            print(json.dumps(retry_cleanup(db, settings.catalog_storage_dir, args.limit)))
    finally:
        database.engine.dispose()


if __name__ == "__main__":
    main()
