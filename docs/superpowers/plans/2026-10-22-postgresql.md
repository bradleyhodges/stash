# Self-hosted PostgreSQL migration

**Goal:** Run web and API against the existing local PostgreSQL database using Drizzle, without Supabase services.

**Architecture:** Preserve NextAuth credentials, API contracts, owner filters, exact financial arithmetic, and atomic write workflows. The imported database has 69 tables in `stash`; use that schema without moving or recreating user data. Use pooled PostgreSQL connections with verified optional TLS, bounded timeouts, and Drizzle for typed reads. Existing tagged SQL write transactions remain supported during migration. Private property photos use a persistent filesystem volume behind authenticated routes. Cache only shared artwork in bounded process memory; keep financial responses private and existing client invalidation.

**Execution:** Superpowers subagent-driven-development with isolated tasks and review. User explicitly authorized autonomous implementation on master; no approval checkpoints or worktree switch.

## Work and validation

- [x] Add validated connection settings, Drizzle schema from live metadata, and shared pool. Verify connectivity, schema, timeout settings and rollback behavior without exposing credentials or changing existing data.
- [x] Replace application PostgREST queries with typed Drizzle/parameterized SQL, preserving joins, owner constraints, pagination, projections and return contracts. Test owner isolation, empty results, totals and financial precision.
- [x] Remove unused Supabase Auth clients and configuration. Keep NextAuth and migrate its user lookup. Replace storage operations with authenticated private local storage with safe paths and atomic writes.
- [x] Provide reproducible clean database bootstrap and existing-database adoption, serialized migrations, Docker builds/Compose, health checks, persistent volumes, backup/restore and operational documentation.
- [x] Remove obsolete runtime dependencies and environment requirements. Run focused regression tests, typechecks, production builds and local database integration checks. Review final diff and commit coherent changes.

## Constraints

Existing `.gitignore`, database keys/package manifest, and lockfile edits predate this task. Incorporate only required integration changes. Never commit the database data export or local secrets. Do not run destructive schema commands or replay exported data. Authenticated owner checks remain mandatory in every query because the imported runtime connection currently uses a superuser.

## Verified implementation

Core commit: `5c46162`. The imported schema and financial records remain in place. Two referenced property images were copied into private local storage and a repeated import copied zero additional objects.

Validation completed: web unit/API tests 1,447 passed; 24 opt-in native database/photo tests passed; database unit tests 64 passed; PostgreSQL connection/query/storage/health checks 9 passed; API worker tests 84 passed; web, API, database, auth and notifications typechecks passed. Six live rollback suites cover income, Stripe, queues, notifications, budget plans and transaction feeds; wealth and transaction write suites also passed. The synthetic feed fixture contained 5,412 rows and completed in approximately 46 ms. Schema audit matched 98 foreign-key relationships and 101 standalone indexes.

Fresh database bootstrap, repeated migrations, Windows/Linux checksum compatibility, checksum rejection, restricted role access and first-administrator provisioning passed. Fresh PostgreSQL 18 Docker initialization, migration and administrator provisioning also passed. Container runtime tests cover sibling-process failure, signal forwarding and scheduler dependency packaging.

The verification found and fixed a stale Stripe pending update that could overwrite a settled transaction. The default component-test run stalled under high worker concurrency; a two-worker rerun passed all 591 tests across 92 files in 287 seconds. Production web, API and migration images built successfully. Both application health routes returned 401 without credentials and 200 with the service token. Credentials sign-in, session lookup, wealth/transaction reads and a synthetic asset create/read passed using the restricted runtime role. These checks passed again after restarting PostgreSQL and both applications. A private photo-volume file written as container UID 1000 persisted across web restart. An isolated custom-format pg_dump restored into a second empty database with matching asset and administrator counts. The test project and volumes were then removed. Automatic command policy blocked deletion of four temporary validation files; their generated credentials refer only to the deleted isolated database. No live financial-provider import or outbound notification was exercised.

Container packaging also declares previously implicit workspace/build dependencies, and health checks reject redirects or non-health response bodies. The shared PostCSS configuration remains unchanged; the API explicitly declares its build plugin. Web/API runtime images are approximately 475 MB/423 MB. The one-shot migration image retains build tooling (approximately 4.9 GB); allow disk capacity for it and Docker build cache.
