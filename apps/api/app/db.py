import re

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker


class Database:
    def __init__(self, url: str, schema: str | None = None):
        parsed = make_url(url)
        if parsed.get_backend_name() != "postgresql":
            raise ValueError("Only PostgreSQL is supported")
        connect_args = {"connect_timeout": 3, "options": "-ctimezone=UTC"}
        if schema:
            if not re.fullmatch(r"test_[0-9a-f]{32}", schema):
                raise ValueError("Invalid isolated test schema")
            connect_args["options"] += f" -csearch_path={schema}"
        self.engine = create_engine(parsed.set(drivername="postgresql+psycopg"), isolation_level="READ COMMITTED", pool_pre_ping=True, hide_parameters=True, echo=False, connect_args=connect_args)
        self.sessions = sessionmaker(self.engine, expire_on_commit=False)
