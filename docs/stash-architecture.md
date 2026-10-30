# Stash architecture and operations

This document describes the implemented wealth application and its operating boundaries. It supplements the [README](../README.md), [self-hosting guide](self-hosting.md), [calculation rules](finance-calculations.md), [Redbark consumer guide](../apps/server/src/jobs/redbark/README.md) and [merchant enrichment guide](../apps/server/src/jobs/merchants/README.md).

## Data flow

```mermaid
flowchart LR
    Portal[Browser portal] --> Core[Fastify core on port 6350]
    Core --> Web[Next web routes on loopback 6351]
    Core --> Jobs[Internal job scheduler]
    Web --> DB[(PostgreSQL cache and wealth ledger)]
    Jobs --> Redbark
    Jobs --> Merchants
    Jobs --> Snapshots
    Jobs --> StripeImport
    Redbark[Scheduled Redbark consumer] -->|GET requests| Provider[Redbark v2]
    Redbark --> DB
    Merchants[Scheduled merchant enrichment] --> DB
    Merchants --> External[OpenAI and Brandfetch]
    Snapshots[Scheduled daily snapshot job] --> DB
    StripeImport[Scheduled Stripe importer] -->|GET requests| Stripe[Stripe API]
    StripeImport --> DB
```

One application container supervises core and Next, alongside a separate PostgreSQL 18 container. Core owns `/_core/` routes, startup migrations, internal jobs, maintenance and instance services; other routes retain Next behavior. Dynamic traffic waits for database/migration readiness. The supervisor drains core before stopping Next and stops the restart unit if either child exits unexpectedly.

The web application's accounts and transactions read the owned PostgreSQL cache. No bank-provider call occurs during those reads or a portal refresh. Redbark remains authoritative for cached bank records. Core's Redbark jobs synchronize pages, handle leases/retries and record provider freshness; they do not initiate transfers or provider refreshes. Merchant enrichment runs separately so external provider latency does not block bank ingestion.

Manual wealth records are a separate ledger. Recording a property, vehicle or other asset can atomically create a new liability, attach owned existing liabilities or mark it outright. Valuations, payments, trades, distributions and super contributions remain separate dated records. Bank transactions do not silently become liability payments or investment trades.

### Database naming

Domain tables use singular names: `property`, `vehicle`, `other_asset`, `liability`, `liability_payment`, `asset_valuation`, `budget`, `holding`, `trade`, `dividend`, `super_account` and `super_contribution`. Read views follow their domain, such as `liability_payment_dto` and `super_account_dto`; cached account reporting uses `bank_account_dto`.

The `wealth_` prefix is reserved for portfolio-wide concepts (`wealth_snapshot`, `wealth_planning`, `wealth_goal`) and their shared command/job infrastructure (`wealth_request`, `wealth_snapshot_job`). Application reads and business rules now live in `packages/database/wealth`; Drizzle queries read the tables directly, and the application-side PostgreSQL helper keeps related writes atomic. Historical migrations keep their original names; a later rename migration preserves existing records, ownership and grants. Compatibility columns added alongside pre-existing property/vehicle/liability fields retain their names to avoid colliding with the original schema.

## Maintainer map

| Area | Files | Responsibility |
| --- | --- | --- |
| Portal routes | `apps/web/app/(routes)/(authenticated)/` | Overview, accounts, property, vehicles, other assets, liabilities, investments, super, budget, goals, history, planning, transactions, rules and bills |
| Shared wealth interface | `apps/web/app/components/wealth/` | Page sections, dialogs, tables, pagination, financial screens and planning controls |
| Navigation and appearance | `apps/web/app/conf/routes.tsx`, `app/components/layout/`, `app/styles.css` | Portal shell, navigation, Stash color tokens and theme behavior |
| Application identity | `packages/auth/index.ts`, `packages/auth/identity.ts`, `packages/auth/restore-epoch.ts` | Credentials sign-in, signed JWT subject, session user ID and restored-instance session invalidation |
| Public runtime and supervision | `apps/server/src/index.ts`, `apps/server/src/server.ts`, `docker/core-supervisor.mjs` | Core routes, Next proxy, readiness, maintenance and bounded shutdown |
| Jobs and instance services | `apps/server/src/jobs/`, `apps/server/src/services/` | Durable scheduling, backups, recovery, Pro monitoring, market data, shared logos and service lifecycle |
| Wealth API | `apps/web/app/api/wealth/route.ts`, `apps/web/lib/wealth/` | Session resolution, request validation/CSRF, bounded reads, typed commands, responses and safe diagnostics |
| Transactions API | `apps/web/app/api/transactions/route.ts`, `apps/web/lib/transactions/` | Owned cached reads, annotations/rules, recurring evidence and explicit decisions |
| Income | `apps/web/app/components/income/`, `apps/web/lib/income/`, `apps/web/app/api/income/` | Employment, rentals, cached receipt attribution and restricted Stripe connection controls |
| Stripe importer | `packages/database/stripe/`, `apps/server/src/jobs/domain.ts` | Encrypted credentials, bounded provider reads, resumable cache writes and durable import health |
| Planning calculations | `apps/web/lib/finance/` | Versioned bounded tax, monthly loan payoff, accessible FIRE and isolated complete-history FIFO |
| Merchant artwork | `apps/web/app/api/merchants/[id]/logo/route.ts` | Authenticated, ownership-checked access to cached bytes; no provider call |
| Bank synchronization | `apps/server/src/jobs/redbark/` | Scheduled enqueue/drain, durable jobs, resource projection and aggregate health |
| Merchant worker | `apps/server/src/jobs/merchants/` | Independent identity/logo enrichment, budgets, leases and provider error handling |
| Daily snapshots | `apps/server/src/jobs/domain.ts`, `packages/database/wealth/jobs.ts` | Bounded internal capture using application-side transactions |
| Domain queries and writes | `packages/database/wealth/`, `income/`, `transactions/`, `stripe/`, `redbark/`, `merchants/` | Direct cache queries, owner checks and atomic application transactions |
| Notifications and administration | `packages/notifications/`, `apps/web/app/components/notifications/` | Roles, settings, scheduling, delivery and cached monthly digests |
| Email | `packages/email/notification.tsx`, `templates/notification.tsx` | HTML/plain-text rendering and Resend delivery |
| Database migrations | `packages/database/scripts/migrations.mjs`, `packages/database/drizzle/bootstrap/`, `packages/database/tests/` | Trusted fresh baseline, checksum-checked upgrades and native integration tests |
| Database client/types | `packages/database/connection-settings.ts`, `transaction.ts`, `drizzle/` | Environment validation, bounded server pool, typed schema and parameterized queries |
| App verification | `apps/web/vitest.config.mts`, `apps/server/tests/`, app package scripts | Focused tests and type checks; `STASH_NEXT_DIST_DIR` isolates web build output |

## Identity and trust boundary

Stash financial ownership uses the **text ID from `stash.user`**, carried as NextAuth's verified JWT subject and exposed as `session.user.id`. It must not be cast to a UUID. Financial APIs verify that the signed subject still exists in `stash.user`; they do not resolve ownership from a request parameter or email fallback.

After first-run recovery, signed cookies must match the destination's private random authentication generation. Only verified credentials sign-in stamps that claim; client session updates cannot replace it. NextAuth, its proxy boundary and direct core authentication use the same check, so retaining `AUTH_SECRET` does not preserve cookies from the archived instance. A generation lookup failure denies access.

Server code uses a shared PostgreSQL pool and parameterized Drizzle queries. The restricted `stash_app` role has server policies; every read and write constrains ownership explicitly. Browsers receive no database credentials. Repository query modules enforce owner/link constraints and transactions serialize conflicting writes. Historical compatibility functions remain in the schema; application routes use repository code. See [self-hosting](self-hosting.md) for migrations, runtime roles and persistent photo storage.

`GET /api/wealth?page=1&limit=100` returns a validated `WealthState`. Each collection has its own pagination metadata; supported page sizes are 1–200. Summary totals come from all active owned rows, independently of the displayed page. `POST /api/wealth` accepts only a validated `WealthCommand`. Its caller-generated UUID request key makes an exact retry safe; reusing a key for a different body is rejected. Multi-record creation and ledger mutations are transactional.

`/api/transactions` serves 50-row pages with account, description and date filters. The `view=suggestions` read produces recurring proposals from up to 5,000 owned cached transactions and exposes when the sample is limited. Manual classification overrides deterministic rules; the first applicable enabled rule wins. Accepting or dismissing a recurring suggestion is explicit and revalidates the owned current proposal. An accepted proposal creates a budget/calendar entry, not a payment.

Financial mutation endpoints require the exact public request origin and compare the submitted CSRF header with the actual cookie. The proxy injects a separate rendering fallback header and never replaces the submitted token. JSON requests are capped at 16 KiB. Responses use private/no-store caching and safe errors. Diagnostics record operation/code rather than request bodies, secrets, SQL messages or financial values. Merchant images use private cache/ETag handling, with ownership checked even for a 304 response.

## Amounts, currencies and balance authority

New stored monetary amounts use PostgreSQL decimal types: ordinary ledger money has two decimal places, while investment units/prices support eight. Requests exceeding supported precision are rejected. Existing property/vehicle/liability values are retained and exposed through additive wealth fields and DTO views. A number returned to TypeScript is a reporting value; it does not change the database's decimal storage.

Cached Redbark records retain the provider's monetary amounts in minor units. The wealth read/DTO boundary and transaction shaping convert them using the currency's exponent, including zero- and three-decimal currencies. Missing values stay unavailable. Row formatting respects currency precision; foreign amounts are not treated as AUD.

AUD is the reporting currency. Bank summaries exclude other currencies and identify those exclusions; bank reports do not automatically convert them. Net worth is known assets plus separately visible super minus liabilities. Investable assets exclude vehicles and a marked primary residence, but are assets before debt. A manual FIRE amount should deduct debt and assets the user cannot access.

A linked liability explicitly chooses `balanceSource: "manual"` or `"bank"`. The manual ledger remains in `currentBalance`; `effectiveBalance` is the amount used for reporting. Bank authority uses the linked owned same-currency account's cached debt balance. The account is removed from the separate bank total to prevent double-counting. Manual authority uses the recorded ledger even when linked. Bank-authoritative liabilities cannot accept manual principal payments because the cached balance already includes bank activity; manual payments preserve principal, interest and fees separately and reject overpayment.

Known stale values remain visible with warnings; freshness is not an availability guarantee. The summary is marked incomplete for missing balances, stale/unavailable bank data, absent bank observation times or observations older than 48 hours, absent/older-than-90-day asset valuations, positive holdings with absent/older-than-7-day prices, and super balances older than 90 days. Account observation time is when Stash saw the record and may differ from the institution's balance date. Failed reads show an error rather than a zero balance. The tracked FIRE portfolio option refuses incomplete or failed data.

## Configuration

Core applies `packages/database/drizzle/bootstrap/schema.sql` for an empty database and then the installed numbered migrations before opening dynamic traffic. The runner uses a transaction, advisory lock and immutable checksums; a failed upgrade remains unready and retries safely. Native integration tests cover empty-database installation, upgrades and repeat initialization. Preserve existing volumes and secrets when adopting the combined deployment; see [self-hosting](self-hosting.md).

Instance/provider settings live in `stash.instance_config`, with exact `STASH_` column-name overrides. Core adapters load their provider configuration when work runs; startup health does not require provider credentials. Shared deployment validation lives in the auth/database packages and `apps/server/src/config.ts`. A passing local build does not establish hosted-provider availability.

| Variable | Consumer | Contract |
| --- | --- | --- |
| `AUTH_SECRET` | Shared authentication | At least 32 characters; server-only NextAuth signing secret |
| `STASH_INSTANCE_URL` | Instance configuration, web/core authentication and links | Actual browser origin, including port; no path, query or credentials. Set this for the combined deployment. |
| `STASH_PUBLIC_ORIGIN`, `NEXTAUTH_URL` | Authentication compatibility | Legacy origin fallbacks when no effective instance origin is set; untrusted forwarded host headers cannot override the configured origin. |
| `DATABASE_URL` / `STASH_DATABASE_URL_FILE` | Core and Next queries | Restricted runtime connection; a direct URL takes precedence. Bounded pool and timeouts; never expose to browsers. |
| `MIGRATION_DATABASE_URL` | Core migrations, full backups and recovery | Owner connection to the same database; excluded from Next's environment. First-run recovery also needs isolated database/role creation and cleanup privileges. |
| `DATABASE_SSL`, `DATABASE_SSL_CA` | PostgreSQL TLS | Literal `true` enables certificate verification; an optional PEM root supplies custom trust. The provided private Docker network uses explicit `false`. |
| `STASH_ENCRYPTION_KEY` | Core and Next stored credentials | Stable 64-character hexadecimal encoding of 32 random bytes; used for current purpose-bound encrypted records. |
| `STASH_INTEGRATION_ENCRYPTION_KEY` | Core legacy credential migration | Old base64 key, needed only when upgrading historical encrypted integration records; excluded from Next. |
| `STASH_REDBARK_API_KEY` | Redbark consumer | Overrides the saved credential for the configured account; required resource scopes must be provisioned. |
| `REDBARK_API_BASE_URL` | Redbark consumer | Optional; accepts only `https://api.redbark.com/v2` with an optional trailing slash. |
| `STASH_OPENAI_API_KEY` | Merchant worker | Overrides the saved provider credential; the integration switch still applies. |
| `STASH_BRANDFETCH_API_KEY`, `STASH_BRANDFETCH_CLIENT_ID` | Merchant worker | Override saved provider key/client ID; the integration switch still applies. |
| `MERCHANT_OPENAI_MODEL` | Merchant worker | Optional model override; current configured default is `gpt-5.4-mini` |
| `BRANDFETCH_LOGO_CACHE_AUTHORIZED` | Merchant worker | `true`/`false`, currently defaults to `true`; set false when image caching is not authorized |
| `STASH_NOTIFY_EMAIL_RESEND_API_KEY` | Notification email | Overrides the encrypted saved Resend credential; email must be enabled and its sender configured. |
| `STASH_DATA_DIR`, `STASH_STORAGE_DIR` | Core persistent paths | `/data` and `/data/storage` in the supplied container. Preserve application state, archives and storage together. |
| `STASH_NEXT_DIST_DIR` | Next web build | Optional output directory; defaults to `.next`. |

The shared keys also define optional Sentry/Better Stack settings and `SECRET_ARCJET_APIKEY`. Cron and healthcheck secrets are obsolete: core owns scheduling and exposes minimal liveness/readiness responses. Provider switches and environment precedence are documented in [instance configuration](instance-configuration.md). No credential belongs in source, screenshots, public environment variables or documentation.

The Redbark association is `user_redbark.user` → the local text `User.id`, and `account_id` → the provider account identity verified through that credential's `/me` response. A financial bank account is a separate `redbark_account` record. Provision the association only through trusted ownership verification. The current consumer uses one configured provider credential; the presence of another owner's association does not provision another credential automatically.

Merchant enrichment is an external-processing feature already separate from transaction reads and recurring detection. Its documented request shaping omits account IDs, user IDs, amounts and full transactions. Review the [merchant guide](../apps/server/src/jobs/merchants/README.md) for descriptor privacy, caching permissions, provider budgets and failure codes before enabling its scheduler.

## Scheduled work and operations

Core registers these initial schedules in `apps/server/src/jobs/domain.ts` and the backup service. Defaults are inserted once; upgrades preserve administrator edits. All expressions below initially use UTC. Inspect persisted history in **Application settings > Jobs** to verify actual runs.

| Internal job | Initial expression (UTC) | Work |
| --- | --- | --- |
| `redbark-snapshot` | `0 * * * *` | Enqueue/resume hourly ingestion |
| `redbark-drain` | `*/5 * * * *` | Drain existing work; does not create a cycle |
| `merchants` | `2-59/5 * * * *` | Independent enrichment drain |
| `metals` | `5 0 * * *` | Refresh configured manual-provider metal prices |
| `wealth` | `15 * * * *` | Bounded daily snapshot capture |
| `stripe` | `*/5 * * * *` | Resume cached Stripe history and refresh pending receipts |
| `notifications` | `*/5 * * * *` | Schedule opted-in events and process durable notification deliveries |
| `market` | `7 * * * *` | Refresh supported Pro FX, crypto and metal observations |
| `backups` | `0 3 * * *` (disabled initially) | Create and retain local archives; upload when configured |

There are no HTTP job execution routes. `/_core/admin/jobs` exposes bounded history, and its `/commands` endpoint persists authenticated administrator commands after origin/CSRF checks. Schedules, enablement and manual runs are durable. Shared groups prevent overlap; Redbark snapshot/drain jobs share one group. Timeout and cancellation are cooperative, and an interrupted lease is recorded instead of blindly replaying side effects. Disabling a schedule does not cancel queued/running work. See the [internal job contract](../apps/server/src/jobs/README.md).

Core separately runs minute heartbeats and hourly entitlement checks so it can report unhealthy database state. Previously confirmed Pro features survive check failures. Backup maintenance drains writers and pauses supervised Next before capture. Local archives retain the latest five successful backups and cannot exceed the supported 16 GiB restore limit, including encryption overhead; failed creation preserves previous archives. Remote upload failure preserves the local archive and reports a partial result. The first-run recovery pipeline only accepts empty destinations, reconstructs trusted schemas, rekeys credentials and reconciles database/file commit evidence after interruption. Follow [self-hosting](self-hosting.md) for recovery keys, storage and upgrade operations.

The wealth job has a 45-second work budget and calls `captureDailySnapshots(signal, 100)` in `packages/database/wealth/jobs.ts`. That function accepts batches of 1–500 and uses per-owner repeatable-read transactions with row locks and savepoints. Eligible owners are processed in bounded order; workers skip owners already locked by another worker. It captures current cached totals for the **Australia/Perth date**, not reconstructed historical prices. Owners already captured that day are skipped. Failed owners wait at least 30 minutes before another attempt; one owner's failure does not erase other successful captures.

`wealth_snapshot_job` is private service-only operational state. For each owner it records `last_attempt_at`, `snapshot_date`, `status` (`complete` or `failed`) and a safe `error_code`. It contains no browser-facing queue controls. Operators should inspect failed statuses alongside internal job history and safe telemetry. A job can complete with an incomplete snapshot when source values are missing or stale; `wealth_snapshot.incomplete` and excluded currencies remain part of the record. Manual capture also uses today's Perth date and can update that day's available totals. No provider is refreshed by either path.

Redbark ingestion and merchant enrichment have their own durable health, leases, retries, usage budgets and retention details in their linked guides. An hourly schedule is not a promise of hourly bank freshness. Monitor backlog, provider limits, failed jobs and observation dates.

## Income and Stripe

`apps/web/lib/income` separates the existing employment/employer records from expected rental income, actual cached receipts and user attribution. The Income interface supports inline employer edits, pay schedules and account links. Legacy shared employers use copy-on-write so one user's edit cannot change another user's employer. Original employment money columns use guarded decimal conversion; migrations stop if existing values cannot be preserved.

`income_rule` and `income_assignment` add attribution without editing provider data. Ambiguous rules require manual review. Bank and Stripe reports use separate provider filters and preserve currency-specific totals. The configuration and receipts APIs are private, bounded and authenticated with the same verified NextAuth owner and CSRF boundary as wealth commands. Calendar preference values use Monday=0 through Sunday=6.

`stripe_connection` and `stripe_transaction` hold provider identity, cached ledger rows and durable job state. Existing `user_preferences.stripe_api_key` holds encrypted credentials after connection verification; only the service role can access that column/table. No secret appears in state DTOs. See [Stripe integration](stripe-integration.md) for provisioning, permissions, fixed provider API version, cache/lease behaviour, failure handling and limits.

## Notifications and administration

Administrators configure global delivery providers, notification identity, digest timing and roles at `/settings/application`. Users choose events, destinations and devices at `/settings/notifications`. The monthly HTML preview never sends a message. Configuration and delivery rules live in TypeScript under `packages/notifications`; they use cached bank tables and recorded wealth snapshots. See [notification setup and operations](notifications.md) for provisioning, privacy, delivery states and limits.

## Validation and release limits

The README contains the exact application test, type-check and isolated-build commands used for verification. The web suite covers wealth API/ownership/validation, transaction transformations/recurrence, planning boundaries and chart server rendering. Redbark and merchant tests exercise their worker contracts separately. Focused checks passed; this does not assert that every legacy repository check or external provider scenario is covered.

Current application-side transaction suites and exact commands are listed in the [database guide](../packages/database/README.md#verification). `pnpm --filter @repo/database test:migrations` covers the installed baseline and upgrades; core's tests cover scheduler/service/authentication boundaries. Native recovery tests create and remove uniquely named disposable databases. Use dedicated test configuration, never a production database, for integration verification. Historical SQL under `packages/setup/supabase` is archival context, not the current installation or verification path.

Current functional limits are explicit: investment prices remain manual by default, with an explicit cached Pro option for supported crypto/metals; asset valuations remain recorded values. There is no brokerage-to-manual-ledger import, general FX conversion of bank reports, workbook import or automatic movement of money. FIFO remains a manual complete-history analytical scenario with no taxable net gain calculation. Salary estimates support bounded adult single resident scenarios for 2025–26 and 2026–27; FIRE keeps super separate and models accumulation rather than retirement withdrawals. See the calculation document for the full assumptions and official sources.

The implementation checkpoints record which native, container and browser checks actually ran. Earlier financial-screen browser checks do not establish coverage of later setup/recovery or settings changes. The fresh-install baseline is implemented; final image/browser checks and hosted-provider configuration must be assessed against the exact release being shipped.
