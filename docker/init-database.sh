#!/bin/sh
set -eu
STASH_DB_PASSWORD="$(cat "${STASH_DB_PASSWORD_FILE:?Set STASH_DB_PASSWORD_FILE}")"
[ -n "$STASH_DB_PASSWORD" ] || { echo "The runtime database password is empty" >&2; exit 1; }
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --set=runtime_password="$STASH_DB_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE stash_app NOLOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stash_app')
\gexec
SELECT format('CREATE ROLE stash_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'runtime_password')
\gexec
GRANT stash_app TO stash_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
