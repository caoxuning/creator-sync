"""Explicit development seed. Never runs during startup or migrations."""
import argparse
import getpass

from sqlalchemy import select

from app.config import Settings
from app.db import Database
from app.models import User
from app.schemas import RegisterInput, WorkspaceInput
from app.services import accounts, workspaces


def main():
    parser = argparse.ArgumentParser(description="Explicit local demo creation, with a private prompted password")
    parser.add_argument("--confirm-development", action="store_true", required=True)
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--workspace", required=True)
    args = parser.parse_args()
    settings = Settings()
    if settings.environment != "development":
        parser.error("Seed is permitted only in development")
    password = getpass.getpass("Private demo password (10..128 characters): ")
    confirmation = getpass.getpass("Confirm password: ")
    if password != confirmation:
        parser.error("Passwords do not match")
    try:
        data = RegisterInput(email=args.email, name=args.name, password=password)
        workspace_data = WorkspaceInput(name=args.workspace, kind="client")
    except ValueError:
        parser.error("Invalid email, name, workspace or password length")
    database = Database(settings.database_url)
    try:
        with database.sessions() as db:
            if db.scalar(select(User).where(User.email == str(data.email))):
                parser.error("Account already exists; existing accounts are never overwritten")
            user, _, _ = accounts.register(db, data)
            workspaces.create(db, user, workspace_data)
        print("Development account and workspace created; password and session are not printed.")
    finally:
        database.engine.dispose()


if __name__ == "__main__":
    main()
