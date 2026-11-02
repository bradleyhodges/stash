# Stash

Stash is an Australian personal wealth application built with Next.js, React, TypeScript, NextAuth, Drizzle ORM and PostgreSQL. The portal combines cached bank information with explicitly recorded assets, debts, investments and financial plans.

The browser reads authenticated Stash APIs backed by PostgreSQL. Application queries and business rules live in TypeScript, with parameterized Drizzle reads and atomic PostgreSQL transactions. The [database maintainer map](packages/database/README.md) points to each domain, including bank logos in `wealth/accounts.ts`. Bank-provider requests run in core's scheduled Redbark consumer. Refreshing a portal page reloads the saved cache; it does not refresh a bank connection.

## What is implemented

- Overview and accounts, with AUD totals, unavailable balances, excluded currencies and freshness indicators.
- Property, vehicles, other assets and liabilities, including outright ownership, linked finance, valuations and separate principal/interest/fee payment records.
- Manually recorded investments, trades, distributions, super balances/contributions, budgets and savings goals.
- Cached transactions, merchant logos, user classifications, deterministic rules, reviewable recurring suggestions and a bills calendar.
- Dedicated Income workspace for existing employment/employer records, linked rental agreements, receipt attribution and optional cached Stripe history. See [Stripe integration](docs/stripe-integration.md) for restricted-key permissions, encryption and scheduling.
- Salary tax, FIRE and loan scenarios, plus a separate manual FIFO scenario. Supported tax rules and calculation assumptions are in [Financial calculations](docs/finance-calculations.md).
- Admin/user roles, administrator-only application settings, opt-in email/web push/Discord/Twilio notifications and a monthly digest with a private preview. See [notifications](docs/notifications.md) for setup and delivery limits.
- Recorded net-worth history and a private scheduled job that captures available cached values once per Perth calendar day.

Prices and valuations can be entered manually; activated Pro instances can also use cached supported cryptocurrency and precious-metal quotes. Cached brokerage holdings and trades are not yet imported into the manual investment ledger. The FIFO tool is a scenario, not a portfolio tax report. The application does not move money, import the reference workbook or infer a bank payment's principal and interest split.

## Self-hosting and database setup

See [Self-hosting](docs/self-hosting.md) for Docker Compose, persistent storage, administrator provisioning, backup and upgrades. One application container runs Fastify core and supervised Next.js, alongside PostgreSQL. Core owns migrations, internal jobs and instance services. Supabase is not required for local operation; hosted Pro services are optional.

The versioned schema-only baseline supports an empty PostgreSQL database. Existing imported installations must contain the complete `stash` schema. Core applies migrations automatically before opening dynamic traffic; migrations run atomically under an advisory lock and reject changed migration checksums. Historical files under `packages/setup/supabase/migrations` are archival and must not be replayed on the new baseline.

## Local development

Use Node.js 24 and the pnpm version pinned in `package.json`:

```powershell
pnpm install
pnpm --filter @repo/database db:migrate
```

Set server-only `DATABASE_URL` in `packages/database/.env`, `apps/web/.env` and `apps/server/.env`. Use `MIGRATION_DATABASE_URL` in core for an elevated migration/backup connection and a restricted application role for runtime. Set `DATABASE_SSL=true` for verified TLS to remote databases; an optional `DATABASE_SSL_CA` supplies the trusted PEM certificate. Docker's private database network uses TLS disabled explicitly.

Configure `STASH_ENCRYPTION_KEY` and `AUTH_SECRET` as described in the self-hosting guide. Application settings live in `stash.instance_config`; optional `STASH_` environment overrides take precedence. See [Instance configuration](docs/instance-configuration.md) for field names, encryption and upgrades. Set `STASH_DATA_DIR` to a persistent absolute directory; its storage, application and backup directories are captured or retained by the integrated backup service. A standalone database-only dump still excludes filesystem images. Existing Supabase images can be transferred with `scripts/import-property-covers.ts` in the database package, using `SOURCE_SUPABASE_URL`, `SOURCE_SUPABASE_SECRET_KEY` and `STASH_STORAGE_DIR`; the importer is resumable and preserves database paths.

For development through core's public origin, run Next and core in separate terminals:

```powershell
pnpm --filter web exec next dev --port 6351 --hostname 127.0.0.1
```

```powershell
pnpm --filter server dev
```

Open `http://localhost:6350` and complete first-run setup. Sign-in uses `stash.user` and the existing password format. The operator command `pnpm --filter @repo/database db:create-admin` remains available for controlled bootstrap, and refuses to replace an existing administrator. Full backup maintenance requires the supervised container runtime.

## Verification

Run these from the repository root:

```powershell
pnpm --filter web test
pnpm --filter server test
pnpm --filter server test:runtime
pnpm --filter web typecheck
pnpm --filter server typecheck
pnpm --filter @repo/design-system test
pnpm --filter @repo/design-system typecheck
```

Separate build directories avoid sharing output with a running development server:

```powershell
$env:STASH_NEXT_DIST_DIR = ".next-verify-income-ready"
pnpm --filter web exec next build
pnpm --filter server build
Remove-Item Env:\STASH_NEXT_DIST_DIR
```

These commands exercise Next.js directly. The apps' `build` scripts also invoke the image-optimization prebuild hook. Do not infer that a passing direct build verifies that separate hook or every repository-wide lint rule.

PostgreSQL migration verification (22 October 2026): 1,447 web unit/API tests, 591 component tests, 24 opt-in native database/photo tests, 64 database unit tests and 84 API worker tests passed. Web, API, database, auth and notifications typechecks passed. Fresh database creation, migration checksums, restricted-role access, first-administrator setup and rollback integration suites passed. See the [migration verification record](docs/superpowers/plans/2026-10-22-postgresql.md) for container checks and scope.

The component suite loads large UI dependency graphs. On machines with limited memory, run it with two workers:

```powershell
pnpm --filter web exec vitest run --config vitest.components.config.mts --maxWorkers=2
pnpm --filter @repo/database test:postgres
pnpm --filter @repo/database test:migrations
```

See [Architecture and operations](docs/stash-architecture.md) for the maintainer map, security boundaries, currency policy, worker status and SQL reproduction checks.
