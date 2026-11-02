# Self-hosting Stash

Stash runs as two containers: one application container and PostgreSQL 18. Fastify core owns public port 6350, startup migrations, internal jobs, backups and Pro services. It supervises Next.js on a private loopback port. The application runs as UID/GID 1000 and normally connects through the restricted `stash_runtime` database login; only core receives the separate owner connection for migrations and complete backups.

## Configure and start

Use Docker Engine and Docker Compose v2.23.1 or newer (the compose file uses inline configuration content). Copy `docker/.env.example` to `docker/.env`. Generate a different random value for each of `STASH_ENCRYPTION_KEY`, `AUTH_SECRET`, `PG_PASSWORD` and `DB_PASSWORD`:

```sh
openssl rand -hex 32
```

Keep all four values across upgrades. Set `STASH_INSTANCE_URL` to the actual browser origin, including its port: for example `http://192.168.1.20:6350` or `https://stash.example.net`. `STASH_WEB_PORT` changes only the host port mapping. Database passwords in the provided compose file must be URL-safe; hexadecimal values avoid escaping mistakes.

For a published image:

```sh
docker compose --env-file docker/.env config --quiet
docker compose --env-file docker/.env pull
docker compose --env-file docker/.env up -d --wait
```

Images are not automatically published by this repository change. To build and test the checked-out source locally:

```sh
docker build --build-arg APP_COMMIT="$(git rev-parse HEAD)" -t stash:local .
node docker/smoke.mjs stash:local
```

For a persistent local deployment, set the `stash.image` value in your compose file to `stash:local` and run `up -d --wait`. The build embeds the supplied Git revision into core; it requires `APP_COMMIT` so production activation metadata is meaningful. Runtime secrets are never build arguments. The image build calls Next directly: the repository image-optimization hook requires a Git checkout and should run before packaging source.

The default deployment exposes only 6350; PostgreSQL and Next's 6351 are private. Behind an HTTPS proxy, set the correct public origin and `TRUST_PROXY` to the proxy's IP/CIDR. The proxy must replace forwarded host, protocol and client-address headers. Do not trust arbitrary forwarded headers. An optional exact `CORS_ORIGIN` list permits other configured mutation origins; it never grants wildcard cookie trust.

## Accounts and integrations

Open the application to complete first-run setup. The wizard creates the administrator, validates Redbark access and saves encrypted settings together. Any existing user closes anonymous provisioning. If Pro activation fails after account creation, sign in and retry activation in instance settings; do not recreate the account.

Configure optional providers in settings. Individual `STASH_` environment overrides remain authoritative, including `false`, `0` and empty secrets. Add overrides to the `stash.environment` section when needed; omit unused variables. Keep credentials out of `NEXT_PUBLIC_` values. Redbark is required; optional integrations can remain disabled.

Jobs are internal core operations. Administrators can change schedules/timezones, enable or disable jobs, request runs, cancel work and inspect history. There are no HTTP cron execution routes or cron secrets. One app instance owns one persistent data directory; do not run multiple replicas against the same directory.

## Persistent data and upgrades

The default named volumes are:

- `stash-data`, mounted at `/data`: private images in `storage`, instance/Pro state in `application`, and the latest five local archives in `backups`.
- `stash-db`, mounted at `/var/lib/postgresql`: PostgreSQL 18 records and migration history.

Docker initializes the application volume with the correct non-root ownership. If you prefer a bind mount such as `./stash/data:/data`, create the host directory first and grant UID/GID 1000 ownership. Bind mounts do not inherit the image's directory ownership. Preserve the complete `/data` tree when moving an instance; mounting only `/data/storage` would lose local archives and Pro identity.

For an existing installation, retain its original database and storage volumes, database login passwords and application encryption key. The old `postgres-data` and `storage-data` volumes are not automatically imported into the new names. Map the existing PostgreSQL volume explicitly and copy private images into the new `/data/storage` directory while application writes are stopped. Never switch an existing stack to empty default volumes and assume its data has migrated.

The database initialization script runs only for an empty PostgreSQL volume. It creates `stash_runtime` with `stash_app` membership and no administrative or RLS-bypass permissions. When adopting an existing database, provide its existing runtime login and owner credentials; changing environment values does not rotate passwords in PostgreSQL. For historical encrypted credentials, pass the old `STASH_INTEGRATION_ENCRYPTION_KEY` to core for the migration. Both database connections must identify the same database.

Before updating, create and download a backup. Pull/build the new image, then recreate the app with the same volumes and secrets. Core applies new migrations under the existing transaction/advisory-lock/checksum boundary before allowing dynamic requests. Failed migrations remain visible in readiness and safe logs; core retries without allowing traffic into a partially migrated schema. PostgreSQL major upgrades require a supported PostgreSQL upgrade or dump/restore procedure; do not mount an older major-version data directory into PostgreSQL 18.

## Backups and recovery keys

In instance settings, download the recovery key before enabling encrypted backups. Encryption is on by default. The scheduled job pauses other writers and the supervised web process, captures a complete native database dump plus images and application state, compresses the archive, encrypts it and resumes the web process. Completed archives are published atomically; only the latest five local archives are retained. Use daily, weekly or monthly schedules, or request a manual run through the Jobs/Backups interface.

Keep the downloaded recovery key separately from the archives. Full archives contain the original application encryption key inside their encrypted payload so encrypted configuration can be recovered. Disabling backup encryption exposes those secrets to anyone who can read the archive. Pro remote upload is optional; failed upload preserves the successful local backup and reports a partial result. Remote replacement is confirmed before the previous remote archive is removed.

Restore from the first-run setup screen of an empty instance using the supervised Docker deployment. Choose a downloaded Stash archive (up to16 GiB) and, for encrypted archives, its separately downloaded recovery-key JSON file. To restore the current Pro backup on another instance, revoke the old instance and enter a new unused product key from the same Pro account. Existing accounts close first-run recovery; the workflow never overwrites an already configured instance.

Recovery authenticates the complete archive, rebuilds its data through the installed application schemas, re-encrypts stored credentials with the destination's deployment key, and upgrades older supported schemas before replacing live data. Archives must use this platform's native backup format and contain migration0010 or later from the installed migration history. The current destination's Pro identity is retained. After completion, sign in with an account and password from the original instance.

Keep the original archive, recovery key and existing instance until the restored data has been checked. If recovery reports that the application cannot safely reopen, retain the entire data volume and recovery journals, restore database connectivity, and restart the app so it can reconcile the database commit and files. Never delete recovery journals to bypass that check. `docker compose down` keeps volumes; `docker compose down -v` deletes them.

## Health, logs and verification

```sh
docker compose --env-file docker/.env ps
docker compose --env-file docker/.env logs --tail=100 stash postgres
```

`/_core/health/live` reports process liveness. `/_core/health/ready` reports database/migration readiness and the maintenance gate. Neither requires a secret or exposes connection details. The container health check additionally requires an exact successful `/health` response from supervised Next through the public proxy, within one eight-second deadline. It refuses redirects or unrelated successful responses. Pro heartbeats also check the web process. If either supervised process exits unexpectedly, the app container exits so Docker can restart the pair. Docker does not restart a running container merely because its health is unhealthy.

`node docker/smoke.mjs <local-image>` creates uniquely named disposable containers/volumes and synthetic credentials, verifies first-run routes and restricted permissions, runs an encrypted native backup through the real maintenance/supervisor bridge, downloads it, restarts the app and compares persistent state and migration checksums. It removes only its own generated project. It never uses provider credentials or an existing application database.

