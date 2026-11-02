# Stash core runtime

`server` is a Node service. It listens on port 6350 and forwards web traffic to a separate Next standalone process on loopback port 6351. It never imports or creates a custom Next server.

## Local development

Run `pnpm dev` from `apps/server` (or the repository root). Portless publishes
`https://web.stash.localhost`; one launcher starts core and Next's normal development
server. Core listens on Portless's assigned loopback port and Next uses a separate,
available loopback port. Running `pnpm dev` from `apps/web` delegates to the same
launcher. Stop any older standalone web development session before starting it.

The launcher preserves shell variables, including Portless's `PORT`, then loads
`apps/server/.env.local`, `apps/server/.env`, `apps/web/.env.local`, `apps/web/.env`
and finally `packages/database/.env` as fallbacks. Server settings take precedence;
existing web credentials and storage remain available while migrating local setup.
The public instance and auth origins use `PORTLESS_URL` so cookies, redirects and
same-origin checks agree. Both processes share the same explicit storage path.
Migration-owner and legacy decryption credentials are withheld from Next.

Core source changes restart the supervised pair; Next handles its own hot reload.
Restart `pnpm dev` after changing environment files or shared server packages.
`STASH_NEXT_PORT` optionally fixes the private web port. Windows shutdown stops
the owned process trees, including Next's worker, to release ports and build locks.
Production continues to use the container supervisor and its Linux snapshot controls.

```sh
pnpm --filter server dev
pnpm --filter server build
pnpm --filter server start
pnpm --filter server test
pnpm --filter server typecheck
pnpm --filter server test:runtime
pnpm --filter server test:integration
```

The integration test reads `packages/database/.env`, creates a random temporary PostgreSQL database, and drops only that database. Its connection needs permission to create databases. Unit and runtime smoke tests need no PostgreSQL service.

## HTTP contract

- `GET /_core/health/live`: process liveness, `{ "status": "ok" }`.
- `GET /_core/health/ready`: 200 `{ "status": "ready" }` only after PostgreSQL connectivity and migrations succeed and maintenance is inactive, otherwise 503 `{ "status": "unavailable" }`. Supervised launches also wait for Next's `/health` response before initial readiness.
- `GET /_core/startup/status`: public, uncached startup progress with fixed task labels, completed update counts, elapsed time, an approximate remaining-time estimate and retry delay. It never includes SQL, migration names, connection details or raw errors.
- `GET /_core/setup/status`: reports whether any user exists. An empty instance receives safe defaults and a signed setup token; any existing user closes anonymous provisioning. Returns 503 until the schema is ready or if the lookup fails.
- The whole `/_core` namespace is reserved. Unknown routes always return a JSON 404 and never reach Next.

Startup and database outages gate dynamic requests before Next or core route handlers can access missing schema. Static Next assets and the favicon remain available. Setup and other page navigation receive a dependency-free progress page until ready; the real setup UI remains owned by Next. The page lists database connectivity, recovery reconciliation, migrations and web readiness. It polls once per second with bounded, non-overlapping requests (less often in a hidden tab), then reloads the original URL when ready. Its bundled script and stylesheet use exact CSP hashes; no remote assets or application bundle are required. API and mutation requests receive a generic 503 with `Retry-After`.

Migration estimates use the observed rate of completed updates and are explicitly approximate. Until there is a usable sample, or while waiting for the web compiler, the page shows that it is estimating. Dependency failures replace the estimate with the real retry delay. Progress reaches 100% only after readiness succeeds; a failed transaction never opens the application. Elapsed time includes retries within the current startup attempt sequence. Operator diagnostics remain in server logs.

Web traffic bypasses Fastify body parsers. The HTTP proxy streams request and response bodies, preserves response status, ordinary headers and separate `Set-Cookie` values, strips hop-by-hop headers, and cancels upstream work on disconnect. Forwarded host, protocol and client address are rebuilt from the configured trust boundary. Development websocket upgrades are limited to `/_next/` and checked against the origin policy.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `6350` | Public core port |
| `HOST` | `0.0.0.0` | Public listener address |
| `NEXT_ORIGIN` | `http://127.0.0.1:6351` | Numeric loopback HTTP origin, with no credentials or path |
| `TRUST_PROXY` | disabled | Explicit IP/CIDR list preferred; hop count and `true` (one hop) supported |
| `CORS_ORIGIN` | empty | Additional exact origins allowed for core cookie mutations; no wildcard cookie trust |
| `NEXT_PROXY_IDLE_TIMEOUT_MS` | `60000` | Upstream idle timeout; active response chunks refresh it |
| `CORE_CONNECTIVITY_RETRY_MS` | `10000` | Retry after PostgreSQL connectivity failure |
| `CORE_MIGRATION_RETRY_MS` | `60000` | Slower retry after deterministic migration failure |
| `CORE_HEALTH_INTERVAL_MS` | `10000` | PostgreSQL health probe interval |
| `SHUTDOWN_GRACE_MS` | `8000` | Total server shutdown budget |

Database settings come from `@repo/database/connection-settings`, including URL-file support, TLS verification and bounded timeouts. `MIGRATION_DATABASE_URL` may provide separate migration credentials. Migrations use the existing database runner, transaction, advisory lock and checksums. They run again after a connectivity outage before readiness is restored. Concurrent setup lookups share one query; database admission reserves two control sessions independently of the twenty setup-read sessions, so local request pressure does not mark the database unhealthy. Failure responses and logs omit SQL, credentials, host details and raw exception messages. Internal logs retain allowlisted PostgreSQL/Node error codes and fixed diagnostic categories for migration checksums, encryption keys, permissions and missing dependencies.

Native backups also use `MIGRATION_DATABASE_URL` when configured, because the normal runtime role cannot read every protected row or the migration ledger. Both URLs must refer to the same instance database. The privileged credential stays in core and is not passed to Next; PostgreSQL tooling receives its password through a temporary private password file. Without separate owner credentials, `DATABASE_URL` must itself have full backup access. Backup creation fails when permissions are insufficient; it never produces a partial archive by enabling row-level filtering.

Trust a reverse proxy only when that proxy removes client-supplied forwarded headers. Numeric hop counts depend on a fixed network topology; explicit peer addresses are safer. Additional origins do not enable cross-origin browser reads; existing web CORS/authentication stays with Next.

## Runtime packaging and lifecycle

The build emits `dist/index.js`, source map and license notices. It bundles the shared connection-settings helper and copies `dist/database/scripts` plus `dist/database/drizzle/bootstrap` unchanged. The migration's dynamic crypto dependency is compiled with its complete dependency graph into `dist/database/node_modules/@repo/crypto`, with a `react-server` export condition. Keep the entire `dist` directory, including that nested package, and production dependencies together. This avoids importing a migration CLI and preserves the source used in migration checksums.

`buildServer` has injectable dependencies and a per-instance lifecycle. Importing either it or the built entry point does not listen or initialize PostgreSQL. `start` listens first, then starts a sequential initializer; no retry can overlap another initializer. Shutdown stops initialization and readiness, drains current web responses within the grace period, then closes proxy sockets and database sessions. Stuck work is forcibly closed at the deadline.

Core starts with the `react-server` Node condition deliberately; its database access is server-only. The separate Next standalone process must start without that condition. `docker/core-supervisor.mjs` owns both child processes, starts Next on `127.0.0.1:6351`, and drains core before stopping Next. The combined image health check requires core readiness and a successful proxied Next health response. Supervised core waits for initial web readiness; ongoing combined image health continues checking both processes. Standalone core tests can omit the web dependency.

`src/index.ts` composes first-run provisioning, durable jobs and the instance services. The seven former API jobs retain their default schedules; market and backup jobs are registered by their services. See [internal jobs](src/jobs/README.md), the domain job READMEs and [self-hosting](../../docs/self-hosting.md) for configuration and operations.

Administrative routes passed through `buildServer`'s `admin` option are scoped to `/_core/admin` and require an authorization hook alongside the route plugin. Production composition installs the signed-session administrator boundary for jobs and instance settings. Setup remains a separate, same-origin signed-token flow that closes after the first account.
