# Redbark consumer

An hourly, durable read-through synchronization of the configured Redbark v2 account into Supabase. Redbark is authoritative. The worker only calls GET operations; it never initiates provider refreshes, creates destination syncs, or changes upstream data.

## Scheduling and provisioning

Deploy `apps/api` as the Vercel project root, with its `vercel.json`. The main endpoint (`GET /cron/redbark/consumer`) enqueues or resumes an hourly cycle at minute zero, UTC. The drain endpoint (`GET /cron/redbark/consumer/drain`) resumes existing work every five minutes. It never creates a cycle. These schedules require a Vercel plan supporting that frequency and a 300-second function duration. Outside Vercel, configure equivalent authenticated scheduler calls.

Configure these server-only environment variables in the API deployment:

| Variable | Purpose |
| --- | --- |
| `CRON_SECRET` | Random secret of at least 16 characters; Vercel sends it as `Authorization: Bearer …`. |
| `REDBARK_API_KEY` | Credential for the source account; grant the documented scopes needed for the resources you want to cache. |
| `SUPABASE_SECRET_KEY` | Supabase backend secret key (`sb_secret_…`); never expose to a browser. |
| `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_URL` | HTTPS project URL. |
| `DATABASE_URL` | Server-only PostgreSQL transaction pooler URL; used for atomic cache/checkpoint writes. |
| `REDBARK_API_BASE_URL` | Optional; only `https://api.redbark.com/v2` is accepted. |

The existing API app also requires its shared authentication/database environment configuration to build and run. No credentials are embedded in the consumer. Unauthorized calls do not construct clients or touch the database.

Persistence is implemented in `packages/database/redbark`, using the shared PostgreSQL transaction helper. The consumer no longer calls `redbark_consumer` RPC. Cached reads elsewhere in the application use Supabase service-client queries.

Apply the migrations in `packages/setup/supabase/migrations` in timestamp order through the normal migration workflow, including `redbark_relational_resources` and `redbark_relationship_indexes`. They have already been applied to the connected `stash` Supabase project. They depend on the existing `public.user_redbark` table. Setup only inserts the authenticated local user's `user` and the verified credential's `GET /me` ID as `account_id`. The database generates the association ID. The worker fills profile fields and links all discovered resources automatically. Never trust an arbitrary account ID supplied by a browser: verify account ownership during linking.

One deployment processes **one configured Redbark credential/account**. It does not infer other users' credentials from the database. This matches the current credential storage model; multi-account ingestion requires explicit server-side credential provisioning. Multiple local owners can share an existing account association.

## Coverage

The planner covers every independently enumerable resource family in the SDK's pinned v2 contract:

- Account profile, connection inventory with included accounts, consents and financial accounts.
- Banking balances/details, posted and pending transactions; brokerage holdings and trades.
- API-key metadata, categories, provider categories, rulesets and rules.
- Destinations and their nested Sheets, Notion, Airtable and YNAB resources.
- Sync definitions, retained run history, and YNAB category mappings.
- Event destinations, retained event inventory and full event details.
- Hosted link sessions and destination links discovered from events, plus previously cached IDs.
- Fiskil, Akahu and SnapTrade institution directories, and connected Plaid institution searches.

Full resource JSON is retained, including provider-specific fields. Credential fields are recursively redacted, including embedded event snapshots. The cache contains sensitive financial information and is accessible only through the service role.

Banking scans request 2,554 elapsed days (`7 × 365 − 1`), staying inside Redbark's approximate seven-year horizon with a day of boundary margin. Subtracting calendar years is unsafe because leap days can exceed the API limit. Document transactions and trades start at year 0001. Redbark's `X-Redbark-Truncated` response causes transaction windows to split recursively, preserving cursor filters and overlapping boundaries safely through upserts. A window that cannot be split fails safely rather than accepting an incomplete snapshot. Every page is checkpointed; individual database batches are capped at 500 records and 500 discovered jobs.

API constraints remain: events and sync runs have upstream retention windows; historical hosted sessions cannot be enumerated without known IDs; Plaid's institution directory requires a search; unsupported provider capabilities, entitlements and scopes may prevent some reads. Directory absence is never treated as deletion because providers may be silently omitted during outages. No worker can recover data that the API does not expose.

## Cache semantics and access

`user_redbark` is the parent of the application's Redbark data. Its `account_id` is the Redbark API account identity; the financial accounts are separate records in `redbark_account`. The entire sanitized profile is stored in `user_redbark.payload`, alongside the existing plan, billing, entitlement and other profile columns. `observed_at` records the profile observation time.

| Table | Relationships |
| --- | --- |
| `redbark_account` | `user_redbark_id` links to the user's association; a composite owner FK also checks the existing `user` column. Institution links include the provider. |
| `redbark_institution` | Belongs to `user_redbark`; key includes provider and institution ID. |
| `redbark_category` | Belongs to `user_redbark`; `parent_id` links to a category owned by the same association. |
| `redbark_account_details`, `redbark_balance` | One row per financial account, with composite owner/account foreign keys. |
| `redbark_holding`, `redbark_trade` | Belong to both the association and financial account. Decimal quantities use PostgreSQL `numeric`. |
| `redbark_transaction` | Belongs to the association and financial account; `category_id` references that association's category. |

Every domain table retains the full API payload, with typed columns for common application queries. Composite keys prevent one user's rows referencing another user's account, category or institution. Full directory records enrich institutions first discovered inside an account; `directory_observed_at` is null until the directory resource has been fetched. Category parents can arrive on later pages: `source_parent_id`/`source_category_id` preserve upstream IDs while the nullable foreign keys resolve automatically when their targets arrive. No invented parent records are created.

Transactions expose `merchant_name`, `merchant_category_code`, `reference` and `extended_description` as generated columns on both `redbark_transaction` and the active `redbark_transactions` view. These columns backfill from existing payloads and stay synchronized with every upsert. Merchant category codes remain strings, including leading zeros; unavailable values remain null. Any additional merchant enrichment returned by the API is retained in `payload`, including fields not yet present in the pinned SDK schema. No merchant name is inferred from the description.

`redbark_resource` retains internal ingestion snapshots for checkpointing, scope reconciliation, replay and ancillary API resource families. Its updates project into the domain tables **in the same database transaction**. Application reads should use the domain tables or active views. Existing snapshots are backfilled by the migration. Inserting another authorized local association for an already-synced source automatically hydrates its related rows from those snapshots. A unique `(user, account_id)` constraint prevents duplicate links. Ownership changes require unlinking and creating a new association; deleting an association cascades its domain rows without affecting other owners of that source.

Upserts become visible page by page. `observed_at` records successful observation and `changed_at` advances only when payload changes. Deletions are tombstones (`deleted_at`), applied only after the whole cycle has no pending work and every task for that kind/scope completed. Failed or skipped scopes keep their previous records. Confirmed deleted parents also tombstone owned children. Active views exclude tombstones; tombstones remain available for recovery and auditing.

Service-only views `redbark_accounts` and `redbark_transactions` expose active records, including `user_redbark_id`. Backend reads must authenticate the application user, resolve their association through `user_redbark.user`, and filter every query by its `user_redbark_id`; the service role bypasses RLS. Direct domain-table reads must also filter `deleted_at IS NULL`. Never accept a caller-supplied association ID without checking its ownership. Use bounded pagination and the transaction-date index. Payloads correspond to the exported `@repo/redbark/types` resource interfaces. Supabase's regenerated types include the foreign-key relationships for nested queries.

The ingestion and domain tables and views have RLS/service-role grants and no anonymous/authenticated access. The transactional RPC and projection functions are `SECURITY INVOKER` with empty search paths and service-only execution. Supabase's informational "RLS enabled no policy" finding is intentional for these backend-only tables.

## Resilience and operations

- A database-clock, globally exclusive 330-second lease prevents overlapping workers. Every mutation checks the owner and expiry; task revisions fence replayed writes. A killed invocation recovers after lease expiry.
- Invocations stop after 240 seconds, leaving headroom beneath the 300-second function limit. Requests have 30-second SDK timeouts; database operations have 15-second deadlines. Abort signals cancel upstream requests and pacing waits.
- Sequential requests are paced below the documented cheap/mid/heavy per-key limits. Transient failures use durable exponential backoff with `Retry-After`, up to five attempts per page. SDK-level retries are disabled to avoid duplicate retry layers.
- Permission, unsupported and missing-resource responses skip the affected task. Authentication failures stop the invocation. Ambiguous database responses stop immediately; the next invocation reloads committed state instead of advancing a stale checkpoint.
- Only one running cycle per source account exists. A long cycle is resumed instead of accumulating hourly duplicates. Large histories may take more than an hour; hourly scheduling is not a freshness guarantee. Monitor backlog and source quotas before increasing throughput.
- Completed cycle/task history is retained for 30 days. Cache records and tombstones are retained; apply an explicit retention policy if required.

HTTP responses are aggregate-only and `no-store`: 200 for completed/partial-with-skips/idle/busy, 202 for pending work, 503 for recorded failures or configuration/upstream/database errors, and 401 for bad authentication. A 503 may follow committed progress; replay is safe. Sentry receives sanitized error codes, never raw payloads, credentials or SQL errors.

Inspect `redbark_consumer_health` for cycle age, pending/failed/skipped counts and `next_attempt_at`. Inspect tasks' `error_code`, `request_id`, `attempts` and `spec.operation` for diagnosis. A partial cycle means one or more resources were unavailable; `user_redbark.last_synced_at` advances only on a fully successful cycle. Use health rows and per-resource `observed_at` to distinguish healthy cached data from unavailable scopes. Alert on stale running cycles, recurring partial/failed cycles and cache age above your application's freshness requirement.

After fixing credentials/scopes or a provider outage, invoke the drain endpoint to resume pending work. Terminal failures are retried by the next hourly cycle. Repeated main calls in the same hour do not create duplicate completed cycles. Do not manually edit cursor/revision state while a worker owns the lease. For recovery from a permanently malformed task, stop the scheduler, wait for lease expiry, inspect the task and repair through an audited administrator operation; do not delete cached financial records to force a refresh.

## Validation

From the repository root:

```sh
pnpm --filter api test:redbark
pnpm --filter api typecheck:redbark
pnpm --filter api typecheck
pnpm --filter @repo/redbark test
pnpm --filter api build
```

Tests use Node's native TypeScript stripping (Node 24 or newer). `tests/redbark/database.sql` and `tests/redbark/relationships.sql` are rollback-only integration suites to run against a migrated PostgreSQL database with Supabase roles and the existing user schema. They cover lease/revision fencing, checkpoints, hourly deduplication, scope-safe tombstones, minimal setup, automatic hydration, late parents, ownership foreign keys, precision, atomic projection failures, unlink cascades and access grants. They were executed successfully against the connected Supabase project, leaving no fixtures behind.

Deployment and a credentialed Redbark smoke run are separate from these tests. After deployment, invoke the main endpoint with the cron bearer secret, observe a cycle through the health view, and confirm expected counts and sample payloads before switching application reads. Never put bearer secrets in query strings or committed command examples.

Contract references: [Redbark v2](https://redbark.com/docs/api-reference/v2/overview), [Vercel cron jobs](https://vercel.com/docs/cron-jobs).
