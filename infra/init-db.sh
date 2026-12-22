#!/usr/bin/env bash
set -eu
psql --username "$POSTGRES_USER" --dbname postgres --set=ON_ERROR_STOP=1 --set=app_password="$POSTGRES_PASSWORD" <<'SQL'
CREATE ROLE bcp LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
CREATE DATABASE bcp OWNER bcp;
SQL
