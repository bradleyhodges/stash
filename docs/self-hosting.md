# Self-hosting Stash

The Compose stack runs PostgreSQL 18, the web application, and the API with its scheduled jobs. A migration service finishes before either application starts. Application containers run as a non-root user and connect as `stash_runtime`, which inherits the limited `stash_app` database role. The administrative password is used only by PostgreSQL and the migration service.

## Configure and start

Use Docker Engine with a recent Compose v2 release supporting optional `env_file` entries. Allow several gigabytes for images and build cache: the migration image retains build tooling, while the web/API runtime images contain standalone application output. Copy `docker/.env.example` to `docker/.env` and fill every required secret. Generate a separate 32-byte hexadecimal value for each database password, `AUTH_SECRET`, `SECRET_HEALTHCHECK_AUTH_KEY`, and `CRON_SECRET`:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

For Stripe or saved notification credentials, generate `STASH_INTEGRATION_ENCRYPTION_KEY` separately using `toString('base64')`. It encrypts Stripe credentials, email/SMS credentials, Discord webhooks and web-push keys. Preserve the existing key when adopting a database and retain it with backups; generating a replacement will not decrypt existing secrets. It can be omitted only when neither integration uses encrypted credentials. Database passwords must be hexadecimal so they can be embedded safely in connection URLs. `STASH_DB_PASSWORD` requires at least 32 hex characters.

Set `STASH_PUBLIC_URL` to the actual browser URL and `STASH_API_URL` to the API URL. Public URLs are embedded during the Next.js build, so changing them requires rebuilding the images. Server secrets are supplied at runtime and are never sent as build arguments.

From the repository root:

```sh
docker compose --env-file docker/.env config --quiet
docker compose --env-file docker/.env up --build -d --wait
```

The default web and API bindings are `127.0.0.1:3000` and `127.0.0.1:3001`. PostgreSQL has no published host port. For remote access, place an HTTPS reverse proxy in front of the application ports, preserve the original host and forwarded protocol headers, and configure the public URLs before building. Change `STASH_BIND_ADDRESS` only when deliberately exposing the application ports on another interface.

## Accounts and integrations

An empty database passes readiness checks; it does not automatically create an account. Create the first administrator after migrations finish. In Bash, enter the credentials interactively so the password is not saved in shell history:

```bash
read -r -p "Username: " STASH_ADMIN_USERNAME
read -r -p "Email: " STASH_ADMIN_EMAIL
read -r -s -p "Password: " STASH_ADMIN_PASSWORD
printf '\n'
export STASH_ADMIN_USERNAME STASH_ADMIN_EMAIL STASH_ADMIN_PASSWORD
docker compose --env-file docker/.env run --rm \
  -e STASH_ADMIN_USERNAME -e STASH_ADMIN_EMAIL -e STASH_ADMIN_PASSWORD \
  migrate node --import tsx --conditions=react-server scripts/create-admin.ts
unset STASH_ADMIN_USERNAME STASH_ADMIN_EMAIL STASH_ADMIN_PASSWORD
```

The command uses the migration service's administrative connection, creates only the first administrator, and refuses to overwrite an existing administrator. Sign in at `STASH_PUBLIC_URL` using the supplied username and password.

Optional provider settings belong in `docker/integrations.env`, which is excluded from image builds. Add only configured values, for example `REDBARK_API_KEY` or `GOLDAPI_API_KEY`; omit unused variables instead of setting them to empty strings. Both application services read this file. Keep service credentials out of public `NEXT_PUBLIC_` settings.

The API container starts both the standalone Next.js server and the scheduler. The scheduler reads `apps/api/vercel.json`, uses UTC, and calls its own API over loopback with `CRON_SECRET`. If either process exits, the supervisor stops the other and Docker restarts the container. Shutdown signals reach both processes, and requests are cancelled before forced termination. Run one API replica with this built-in scheduler to avoid duplicate schedules.

## Upgrades and existing databases

Back up the database and photo volume before updating. Build and start the new stack with the same command above; migrations run before the updated applications start. Check `docker compose --env-file docker/.env logs migrate` if deployment stops at the migration step. Migrations are transactional and tracked by the database migration journal.

For an existing instance, follow the database adoption instructions in the root README before switching application connections. The PostgreSQL initialization script runs only for a new data volume: attaching an existing database does not create or rotate `stash_runtime`. Create the runtime login with a securely supplied password and grant it `stash_app`; run migrations with a separate administrative connection. Do not point application containers at the administrative account. Changing a password in the Compose environment alone does not change a password already stored in PostgreSQL.

This stack uses the PostgreSQL 18 volume location `/var/lib/postgresql`. Do not attach an older major-version data directory directly; use a supported PostgreSQL upgrade or dump/restore procedure.

## Backups and restoration

Two named volumes contain persistent state:

- `postgres-data`: database records, encrypted integration credentials, and cached database artwork.
- `storage-data`: private property photos mounted at `/data/storage` in the web container.

Database backups do not contain the photo files. Stop application writes or coordinate a consistent backup of both stores. For a database dump, run the following from a POSIX shell and store the result outside the containers:

```sh
docker compose --env-file docker/.env exec -T postgres pg_dump -U stash_admin -d stash -Fc > stash.dump
```

Back up the `storage-data` volume separately using your Docker volume backup tooling, and retain the runtime encryption key securely. Restore the database and photos together, retaining ownership compatible with container UID/GID 1000 for the photo files. Test restoration before relying on a backup. `docker compose down` keeps named volumes; `docker compose down -v` deletes them.

## Health and logs

Container health checks call `/healthz` using `SECRET_HEALTHCHECK_AUTH_KEY` and verify database readiness. They do not require a user account or expose database details. Inspect state and operational logs with:

```sh
docker compose --env-file docker/.env ps
docker compose --env-file docker/.env logs --tail=100 web api migrate
```

A failing readiness check marks a container unhealthy; Docker's restart policy restarts exited processes, not merely unhealthy containers. Monitor health status and investigate database connectivity or migration failures rather than relying on restarts alone.
