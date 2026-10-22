#!/bin/sh
set -eu
: "${STASH_DB_PASSWORD:?Set STASH_DB_PASSWORD}"
# Hex passwords can also be embedded in the application connection URL unchanged.
case "$STASH_DB_PASSWORD" in *[!a-fA-F0-9]*|'') echo "STASH_DB_PASSWORD must be hexadecimal" >&2; exit 1;; esac
[ "${#STASH_DB_PASSWORD}" -ge 32 ] || { echo "STASH_DB_PASSWORD must contain at least 32 hex characters" >&2; exit 1; }
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --set=runtime_password="$STASH_DB_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE stash_app NOLOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stash_app')
\gexec
SELECT format('CREATE ROLE stash_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'runtime_password')
\gexec
GRANT stash_app TO stash_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
