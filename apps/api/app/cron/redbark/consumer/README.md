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
| `REDBARK_API_BASE_URL` | Optional; only `https://api.redbark.com/v2` is accepted. |

The existing API app also requires its shared authentication/database environment configuration to build and run. No credentials are embedded in the consumer. Unauthorized calls do not construct clients or touch the database.

Apply `packages/setup/supabase/migrations/20261008064909_redbark_consumer_cache.sql` through the normal migration workflow. It has already been applied to the connected `stash` Supabase project. The migration depends on the existing `public.user_redbark` table. Before the first run, an administrator must associate the credential's `GET /me` account ID with the correct local user in `user_redbark`. The worker refuses to invent this ownership association.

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

Banking scans explicitly request the documented seven-year horizon (with one day of boundary margin); document transactions and trades start at year 0001. Redbark's `X-Redbark-Truncated` response causes transaction windows to split recursively, preserving cursor filters and overlapping boundaries safely through upserts. A window that cannot be split fails safely rather than accepting an incomplete snapshot. Every page is checkpointed; individual database batches are capped at 500 records and 500 discovered jobs.

API constraints remain: events and sync runs have upstream retention windows; historical hosted sessions cannot be enumerated without known IDs; Plaid's institution directory requires a search; unsupported provider capabilities, entitlements and scopes may prevent some reads. Directory absence is never treated as deletion because providers may be silently omitted during outages. No worker can recover data that the API does not expose.

## Cache semantics and access

`redbark_cache_resource` is the canonical cache, keyed by `(source_account_id, kind, scope_id, resource_id)`. Financial account IDs scope transactions/holdings/trades; parent IDs scope rules, sync runs and destination resources. Composite resource IDs prevent collisions in provider categories and destination trees. The existing flattened `redbark_account` table is left intact and is **not** maintained by this worker; migrate application reads to the new cache/views.

Upserts become visible page by page. `observed_at` records successful observation and `changed_at` advances only when payload changes. Deletions are tombstones (`deleted_at`), applied only after the whole cycle has no pending work and every task for that kind/scope completed. Failed or skipped scopes keep their previous records. Confirmed deleted parents also tombstone owned children. Active views exclude tombstones; tombstones remain available for recovery and auditing.

Service-only views `redbark_cached_accounts` and `redbark_cached_transactions` expose active records. Backend application reads must authenticate the application user, resolve their permitted source account through `user_redbark`, and filter every query by that `source_account_id`; the service role bypasses RLS. Never accept a caller-supplied account ID without this authorization check. Use bounded pagination and the transaction-date index, not unbounded client-side filtering. Cache payloads can be narrowed with the exported `@repo/redbark/types` resource interfaces after checking `kind`.

The four new tables and three views have RLS/service-role grants and no anonymous/authenticated access. The transactional RPC is `SECURITY INVOKER` with an empty search path and service-only execution. Supabase's informational "RLS enabled no policy" finding is intentional for these backend-only tables.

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

Tests use Node's native TypeScript stripping (Node 24 or newer). `tests/redbark/database.sql` is a rollback-only integration suite to run against a migrated PostgreSQL database with Supabase roles and the existing user schema. It covers lease fencing, revision fencing, checkpointing, hourly deduplication, scope-safe tombstones, retry recovery and access grants. It was executed successfully against the connected Supabase project, leaving no fixtures behind.

Deployment and a credentialed Redbark smoke run are separate from these tests. After deployment, invoke the main endpoint with the cron bearer secret, observe a cycle through the health view, and confirm expected counts and sample payloads before switching application reads. Never put bearer secrets in query strings or committed command examples.

Contract references: [Redbark v2](https://redbark.com/docs/api-reference/v2/overview), [Vercel cron jobs](https://vercel.com/docs/cron-jobs).
