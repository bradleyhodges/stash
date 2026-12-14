#!/bin/sh
set -e

# Initialise bind-mounted storage before dropping privileges.
if [ "$(id -u)" = "0" ]; then
  for directory in /data /logs; do
    if [ "$(stat -c '%u' "$directory")" = "0" ] && [ -w "$directory" ]; then
      chmod 0700 "$directory"
      chown node:node "$directory"
    fi
  done

  # Re-execute the entrypoint as the unprivileged application user.
  exec gosu node:node "$0" "$@"
fi

# Resolve _FILE env vars into their base names (e.g. JWT_SECRET_FILE -> JWT_SECRET)
# Supports Docker Secrets and file-based secret management.
for var in DATABASE_URL MIGRATION_DATABASE_URL DB_PASSWORD PG_PASSWORD STASH_ENCRYPTION_KEY AUTH_SECRET STASH_INTEGRATION_ENCRYPTION_KEY; do
  file_var="${var}_FILE"
  file_path=$(printenv "$file_var" 2>/dev/null) || file_path=''
  current_val=$(printenv "$var" 2>/dev/null) || current_val=''

  [ -z "$file_path" ] && continue

  if [ -n "$current_val" ]; then
    echo "[Stash] WARNING: Both $var and ${file_var} are set; using $var" >&2
  elif [ ! -f "$file_path" ]; then
    echo "[Stash] ERROR: ${file_var}=${file_path} but file not found" >&2
    exit 1
  elif [ ! -r "$file_path" ]; then
    echo "[Stash] ERROR: ${file_var}=${file_path} exists but is not readable" >&2
    exit 1
  else
    val=$(tr -d '\r' < "$file_path")
    if [ -z "$val" ]; then
      echo "[Stash] ERROR: ${file_var} file is empty: ${file_path}" >&2
      exit 1
    fi
    export "$var=$val"
  fi
done

# Ensure application directories exist with private permissions.
(
  umask 077

  mkdir -p \
    "${STASH_DATA_DIR:-/data}/application" \
    "${STASH_DATA_DIR:-/data}/backups" \
    "${STASH_STORAGE_DIR:-/data/storage}"
)

exec "$@"
