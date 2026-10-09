# Stash architecture and operations

This document describes the implemented wealth application and its operating boundaries. It supplements the [README](../README.md), [calculation rules](finance-calculations.md), [Redbark consumer guide](../apps/api/app/cron/redbark/consumer/README.md) and [merchant enrichment guide](../apps/api/app/cron/merchants/README.md).

## Data flow

```mermaid
flowchart LR
    Portal[Browser portal] --> Web[Authenticated Stash web APIs]
    Web --> DB[(Supabase cache and wealth ledger)]
    Redbark[Scheduled Redbark consumer] -->|GET requests| Provider[Redbark v2]
    Redbark --> DB
    Merchants[Scheduled merchant enrichment] --> DB
    Merchants --> External[OpenAI and Brandfetch]
    Snapshots[Scheduled daily snapshot job] --> DB
    StripeImport[Scheduled Stripe importer] -->|GET requests| Stripe[Stripe API]
    StripeImport --> DB
```

The web application's accounts and transactions read the owned Supabase cache. No bank-provider call occurs during those reads or a portal refresh. Redbark remains authoritative for cached bank records. The API worker synchronizes pages, handles leases/retries and records provider freshness; it does not initiate transfers or provider refreshes. Merchant enrichment runs separately so external provider latency does not block bank ingestion.

Manual wealth records are a separate ledger. Recording a property, vehicle or other asset can atomically create a new liability, attach owned existing liabilities or mark it outright. Valuations, payments, trades, distributions and super contributions remain separate dated records. Bank transactions do not silently become liability payments or investment trades.

### Database naming

Domain tables use singular names: `property`, `vehicle`, `other_asset`, `liability`, `liability_payment`, `asset_valuation`, `budget`, `holding`, `trade`, `dividend`, `super_account` and `super_contribution`. Read views follow their domain, such as `liability_payment_dto` and `super_account_dto`; cached account reporting uses `bank_account_dto`.

The `wealth_` prefix is reserved for portfolio-wide concepts (`wealth_snapshot`, `wealth_planning`, `wealth_goal`) and their shared command/job infrastructure (`wealth_request`, `wealth_snapshot_job`). Application reads and business rules now live in `packages/database/wealth`; Supabase service-client queries read the tables directly, and the application-side PostgreSQL helper keeps related writes atomic. Historical migrations keep their original names; a later rename migration preserves existing records, ownership and grants. Compatibility columns added alongside pre-existing property/vehicle/liability fields retain their names to avoid colliding with the original schema.

## Maintainer map

| Area | Files | Responsibility |
| --- | --- | --- |
| Portal routes | `apps/web/app/(routes)/(authenticated)/` | Overview, accounts, property, vehicles, other assets, liabilities, investments, super, budget, goals, history, planning, transactions, rules and bills |
| Shared wealth interface | `apps/web/app/components/wealth/` | Page sections, dialogs, tables, pagination, financial screens and planning controls |
| Navigation and appearance | `apps/web/app/conf/routes.tsx`, `app/components/layout/`, `app/styles.css` | Portal shell, navigation, Stash color tokens and theme behavior |
| Application identity | `packages/auth/index.ts`, `packages/auth/identity.ts` | Credentials sign-in, signed JWT subject and session user ID |
| Wealth API | `apps/web/app/api/wealth/route.ts`, `apps/web/lib/wealth/` | Session resolution, request validation/CSRF, bounded reads, typed commands, responses and safe diagnostics |
| Transactions API | `apps/web/app/api/transactions/route.ts`, `apps/web/lib/transactions/` | Owned cached reads, annotations/rules, recurring evidence and explicit decisions |
| Income | `apps/web/app/components/income/`, `apps/web/lib/income/`, `apps/web/app/api/income/` | Employment, rentals, cached receipt attribution and restricted Stripe connection controls |
| Stripe importer | `packages/database/stripe/`, `apps/api/app/cron/stripe/` | Encrypted credentials, bounded provider reads, resumable cache writes and durable import health |
| Planning calculations | `apps/web/lib/finance/` | Versioned bounded tax, monthly loan payoff, accessible FIRE and isolated complete-history FIFO |
| Merchant artwork | `apps/web/app/api/merchants/[id]/logo/route.ts` | Authenticated, ownership-checked access to cached bytes; no provider call |
| Bank synchronization | `apps/api/app/cron/redbark/consumer/` | Scheduled enqueue/drain, durable jobs, resource projection and aggregate health |
| Merchant worker | `apps/api/app/cron/merchants/` | Independent identity/logo enrichment, budgets, leases and provider error handling |
| Daily snapshots | `apps/api/app/cron/wealth/route.ts`, `packages/database/wealth/jobs.ts` | Authorized bounded capture using application-side transactions |
| Domain queries and writes | `packages/database/wealth/`, `income/`, `transactions/`, `stripe/`, `redbark/`, `merchants/` | Direct cache queries, owner checks and atomic application transactions |
| Notifications and administration | `packages/notifications/`, `apps/web/app/components/notifications/` | Roles, settings, scheduling, delivery and cached monthly digests |
| Email | `packages/email/notification.tsx`, `templates/notification.tsx` | HTML/plain-text rendering and Resend delivery |
| Database migrations | `packages/setup/supabase/migrations/`, `packages/database/tests/` | Schema history and rollback integration tests |
| Database client/types | `packages/database/keys.ts`, `server.ts`, `types/supabase.ts` | Environment validation, server service client and generated schema contracts |
| App verification | `apps/web/vitest.config.mts`, `apps/api/tests/`, app package scripts | Focused tests and type checks; `STASH_NEXT_DIST_DIR` isolates build output |

## Identity and trust boundary

Stash financial ownership uses the **text ID from `public."User"`**, carried as NextAuth's verified JWT subject and exposed as `session.user.id`. It is not Supabase Auth's `auth.uid()` and must not be cast to a UUID. Financial APIs verify that the signed subject still exists in `User`; they do not resolve ownership from a request parameter or email fallback.

Server code creates a Supabase service client. Because that role bypasses RLS, every read and write still constrains ownership explicitly. Financial tables, cache tables and operational queues have RLS enabled with browser roles denied access. Repository query modules enforce owner/link constraints; parameterized PostgreSQL transactions serialize conflicting writes. Historical service-only RPCs remain available for older deployments during rollout; current routes do not call them. Browser Supabase credentials do not authorize direct financial-table access.

`GET /api/wealth?page=1&limit=100` returns a validated `WealthState`. Each collection has its own pagination metadata; supported page sizes are 1–200. Summary totals come from all active owned rows, independently of the displayed page. `POST /api/wealth` accepts only a validated `WealthCommand`. Its caller-generated UUID request key makes an exact retry safe; reusing a key for a different body is rejected. Multi-record creation and ledger mutations are transactional.

`/api/transactions` serves 50-row pages with account, description and date filters. The `view=suggestions` read produces recurring proposals from up to 5,000 owned cached transactions and exposes when the sample is limited. Manual classification overrides deterministic rules; the first applicable enabled rule wins. Accepting or dismissing a recurring suggestion is explicit and revalidates the owned current proposal. An accepted proposal creates a budget/calendar entry, not a payment.

Financial mutation endpoints require the exact public request origin and compare the submitted CSRF header with the actual cookie. The proxy injects a separate rendering fallback header and never replaces the submitted token. JSON requests are capped at 16 KiB. Responses use private/no-store caching and safe errors. Diagnostics record operation/code rather than request bodies, secrets, SQL messages or financial values. Merchant images use private cache/ETag handling, with ownership checked even for a 304 response.

## Amounts, currencies and balance authority

New stored monetary amounts use PostgreSQL decimal types: ordinary ledger money has two decimal places, while investment units/prices support eight. Requests exceeding supported precision are rejected. Existing property/vehicle/liability values are retained and exposed through additive wealth fields and DTO views. A number returned to TypeScript is a reporting value; it does not change the database's decimal storage.

Cached Redbark records retain the provider's monetary amounts in minor units. The wealth read/DTO boundary and transaction shaping convert them using the currency's exponent, including zero- and three-decimal currencies. Missing values stay unavailable. Row formatting respects currency precision; foreign amounts are not treated as AUD.

AUD is the reporting currency. Summaries exclude other currencies and identify those exclusions; no FX conversion exists. Net worth is known assets plus separately visible super minus liabilities. Investable assets exclude vehicles and a marked primary residence, but are assets before debt. A manual FIRE amount should deduct debt and assets the user cannot access.

A linked liability explicitly chooses `balanceSource: "manual"` or `"bank"`. The manual ledger remains in `currentBalance`; `effectiveBalance` is the amount used for reporting. Bank authority uses the linked owned same-currency account's cached debt balance. The account is removed from the separate bank total to prevent double-counting. Manual authority uses the recorded ledger even when linked. Bank-authoritative liabilities cannot accept manual principal payments because the cached balance already includes bank activity; manual payments preserve principal, interest and fees separately and reject overpayment.

Known stale values remain visible with warnings; freshness is not an availability guarantee. The summary is marked incomplete for missing balances, stale/unavailable bank data, absent bank observation times or observations older than 48 hours, absent/older-than-90-day asset valuations, positive holdings with absent/older-than-7-day prices, and super balances older than 90 days. Account observation time is when Stash saw the record and may differ from the institution's balance date. Failed reads show an error rather than a zero balance. The tracked FIRE portfolio option refuses incomplete or failed data.

## Configuration

Use the existing Stash database baseline and migration workflow described in the README. A fresh-install release requires a reviewed schema-only baseline and a complete empty-database replay; current migrations alone do not define the original `User`, `user_redbark`, property, vehicle, liability or ULID dependencies. No production data dump is needed for that prerequisite.

Shared app validation lives in `packages/auth/keys.ts`, `packages/database/keys.ts`, `packages/observability/keys.ts` and `packages/security/keys.ts`. Worker-specific validation is lazy in the cron routes, so missing worker credentials do not mean that an otherwise passing app build has provisioned a worker.

| Variable | Consumer | Contract |
| --- | --- | --- |
| `AUTH_SECRET` | Shared authentication | At least 32 characters; server-only NextAuth signing secret |
| `NEXTAUTH_URL` | Web authentication | Public web application origin; the existing NextAuth warning remains when absent |
| `STASH_PUBLIC_ORIGIN` | Web mutations | Exact public origin for reverse proxies; falls back to `NEXTAUTH_URL`, then the request origin. No path, query or credentials. Forwarded host headers do not override it. |
| `NEXT_PUBLIC_SUPABASE_URL` | Shared database clients | HTTPS project URL; `SUPABASE_URL` is the supported fallback |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Shared database validation/client | `sb_publishable_…` key; supported fallback name is `NEXT_PUBLIC_SUPABASE_ANON_KEY`, with the same validated key format |
| `SUPABASE_SECRET_KEY` | Server database access | `sb_secret_…` backend key; never expose through a public variable or client response |
| `DATABASE_URL` | Web and API server transactions | Supabase transaction pooler URL; prepared statements disabled, bounded pool, verified TLS. Never expose to the browser. See [database guide](../packages/database/README.md). |
| `DATABASE_SSL_CA` | PostgreSQL TLS | Optional PEM root for a different deployment; defaults to the bundled public Supabase root |
| `CRON_SECRET` | Scheduled API endpoints | Secret sent only as `Authorization: Bearer <CRON_SECRET>`; use at least 16 characters |
| `STASH_INTEGRATION_ENCRYPTION_KEY` | Web and API servers | Same stable base64-encoded 32-byte key for Stripe and notification credentials; required when storing or decrypting integration secrets |
| `REDBARK_API_KEY` | Redbark consumer | Server credential for one configured upstream account; required resource scopes must be provisioned |
| `REDBARK_API_BASE_URL` | Redbark consumer | Optional; defaults to `https://api.redbark.com/v2`; route validation permits only that v2 origin/path |
| `OPENAI_API_KEY` | Merchant worker | Server provider credential |
| `BRANDFETCH_API_KEY`, `BRANDFETCH_CLIENT_ID` | Merchant worker | Provider key and client ID |
| `MERCHANT_OPENAI_MODEL` | Merchant worker | Optional model override; current configured default is `gpt-5.4-mini` |
| `BRANDFETCH_LOGO_CACHE_AUTHORIZED` | Merchant worker | `true`/`false`, currently defaults to `true`; set false when image caching is not authorized |
| `RESEND_TOKEN` | Notification email | Optional server-only fallback when no encrypted admin-configured Resend key is stored |
| `STASH_NEXT_DIST_DIR` | Both app Next.js configurations | Optional output directory; defaults to `.next` |

The shared keys also define optional Sentry/Better Stack settings, `SECRET_ARCJET_APIKEY` and `NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED`. The app env files define optional `SECRET_HEALTHCHECK_AUTH_KEY`; consult the actual key files before enabling a feature. No key value belongs in source, screenshots or this documentation. Verification still reports the existing NextAuth `NEXTAUTH_URL` warning and the Next.js `metadataBase` warning; canonical origin/metadata configuration needs attention for a release.

The Redbark association is `user_redbark.user` → the local text `User.id`, and `account_id` → the provider account identity verified through that credential's `/me` response. A financial bank account is a separate `redbark_account` record. Provision the association only through trusted ownership verification. The current consumer uses one configured provider credential; the presence of another owner's association does not provision another credential automatically.

Merchant enrichment is an external-processing feature already separate from transaction reads and recurring detection. Its documented request shaping omits account IDs, user IDs, amounts and full transactions. Review the [merchant guide](../apps/api/app/cron/merchants/README.md) for descriptor privacy, caching permissions, provider budgets and failure codes before enabling its scheduler.

## Scheduled work and operations

`apps/api/vercel.json` records these cron expressions. They describe scheduler requirements; checking in a schedule or passing a build does not prove that calls are running in an environment.

| Endpoint | Expression (UTC) | Work |
| --- | --- | --- |
| `GET /cron/redbark/consumer` | `0 * * * *` | Enqueue/resume hourly ingestion |
| `GET /cron/redbark/consumer/drain` | `*/5 * * * *` | Drain existing work; does not create a cycle |
| `GET /cron/merchants` | `2-59/5 * * * *` | Independent enrichment drain |
| `GET /cron/wealth` | `15 * * * *` | Bounded daily snapshot capture |
| `GET /cron/stripe` | `*/5 * * * *` | Resume cached Stripe history and refresh pending receipts |
| `GET /cron/notifications` | `*/5 * * * *` | Schedule opted-in events and process durable notification deliveries |

Every scheduler request must carry the exact bearer header. Query-string secrets are not accepted. Unauthorized calls do not create credentialed clients or touch the database. The shared Redbark/wealth handler rejects a missing/short cron secret, cancels work at its time budget, reports recorded failures and returns no-store aggregate results: 401 unauthorized, 503 failure/configuration errors, 202 pending work, or 200 complete/idle/busy outcomes. Merchant work uses the same header comparator and its own failure response handling.

The wealth route has a 45-second work budget and calls `captureDailySnapshots(signal, 100)` in `packages/database/wealth/jobs.ts`. That function accepts batches of 1–500 and uses per-owner repeatable-read transactions with row locks and savepoints. Eligible owners are processed in bounded order; workers skip owners already locked by another worker. It captures current cached totals for the **Australia/Perth date**, not reconstructed historical prices. Owners already captured that day are skipped. Failed owners wait at least 30 minutes before another attempt; one owner's failure does not erase other successful captures.

`wealth_snapshot_job` is private service-only operational state. For each owner it records `last_attempt_at`, `snapshot_date`, `status` (`complete` or `failed`) and an SQLSTATE `error_code`. It contains no browser-facing queue controls. Operators should inspect failed statuses alongside the cron response and safe telemetry. A job can complete with an incomplete snapshot when source values are missing or stale; `wealth_snapshot.incomplete` and excluded currencies remain part of the record. Manual capture also uses today's Perth date and can update that day's available totals. No provider is refreshed by either path.

Redbark ingestion and merchant enrichment have their own durable health, leases, retries, usage budgets and retention details in their linked guides. An hourly schedule is not a promise of hourly bank freshness. Monitor backlog, provider limits, failed jobs and observation dates.

## Income and Stripe

`apps/web/lib/income` separates the existing employment/employer records from expected rental income, actual cached receipts and user attribution. The Income interface supports inline employer edits, pay schedules and account links. Legacy shared employers use copy-on-write so one user's edit cannot change another user's employer. Original employment money columns use guarded decimal conversion; migrations stop if existing values cannot be preserved.

`income_rule` and `income_assignment` add attribution without editing provider data. Ambiguous rules require manual review. Bank and Stripe reports use separate provider filters and preserve currency-specific totals. The configuration and receipts APIs are private, bounded and authenticated with the same verified NextAuth owner and CSRF boundary as wealth commands. Calendar preference values use Monday=0 through Sunday=6.

`stripe_connection` and `stripe_transaction` hold provider identity, cached ledger rows and durable job state. Existing `user_preferences.stripe_api_key` holds encrypted credentials after connection verification; only the service role can access that column/table. No secret appears in state DTOs. See [Stripe integration](stripe-integration.md) for provisioning, permissions, fixed provider API version, cache/lease behaviour, failure handling and limits.

## Notifications and administration

Administrators configure global delivery providers, notification identity, digest timing and roles at `/settings/application`. Users choose events, destinations and devices at `/settings/notifications`. The monthly HTML preview never sends a message. Configuration and delivery rules live in TypeScript under `packages/notifications`; they use cached bank tables and recorded wealth snapshots. See [notification setup and operations](notifications.md) for provisioning, privacy, delivery states and limits.

## Validation and release limits

The README contains the exact application test, type-check and isolated-build commands used for verification. The web suite covers wealth API/ownership/validation, transaction transformations/recurrence, planning boundaries and chart server rendering. Redbark and merchant tests exercise their worker contracts separately. Focused checks passed; this does not assert that every legacy repository check or external provider scenario is covered.

Current application-side rollback suites and exact commands are listed in the [database guide](../packages/database/README.md#verification). They cover the migrated TypeScript transaction paths. The following older SQL suites verify historical migrations and compatibility functions; they are retained for rollout comparisons and passed against the existing Supabase project. To reproduce through `psql`, configure an authorized PostgreSQL connection to the intended migrated project first, then run from the repository root:

```powershell
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/wealth_integration.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/wealth_bank_money.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/wealth_balance_authority.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/transaction_automation.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/daily_wealth_snapshots.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/domain_table_names.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/income_integration.sql
psql --set=ON_ERROR_STOP=1 --file=packages/setup/supabase/tests/stripe_cache.sql
```

These reproduction commands require database connection configuration and permission to assume `service_role`. Completed project checks executed the rollback files against the existing schema; they did not verify an empty-database install. Each file opens a transaction and rolls back synthetic fixtures. The snapshot test temporarily isolates real owners from its candidate batch inside that transaction.

Current functional limits are explicit: manual investment prices/asset valuations, no brokerage-to-manual-ledger import, no FX conversion, no workbook import, and no automatic movement of money. FIFO remains a manual complete-history analytical scenario with no taxable net gain calculation. Salary estimates support bounded adult single resident scenarios for 2025–26 and 2026–27; FIRE keeps super separate and models accumulation rather than retirement withdrawals. See the calculation document for the full assumptions and official sources.

Desktop/mobile/theme browser checks passed for the documented navigation, financed-asset dialogs, income forms, matching rules and theme flows. The implementation plan records verification and commits. Fresh-install reproducibility remains a separate release prerequisite until the missing baseline and empty-database replay are delivered.
