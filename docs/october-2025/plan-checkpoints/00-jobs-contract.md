# Internal jobs migration contract

Read-only inventory completed 2026-10-28. Implement stage 02 after core foundation review. Do not read or implement `open-matching.md`.

## Job registry

All defaults preserve the current UTC cron schedule. Reporting dates in domain functions remain unchanged.

| ID | Schedule | Runner | Budget |
| --- | --- | --- | --- |
| redbark-snapshot | `0 * * * *` | `consume({ enqueue: true })` | 240 seconds |
| redbark-drain | `*/5 * * * *` | `consume({ enqueue: false })` | 240 seconds |
| merchants | `2-59/5 * * * *` | `enrich()` | 240 seconds, 60 claims, concurrency 3 |
| metals | `5 0 * * *` | `syncMetalPrices()` + GoldAPI reader | 45 seconds |
| wealth | `15 * * * *` | `captureDailySnapshots()` | 45 seconds |
| stripe | `*/5 * * * *` | `syncStripe()` | 45 seconds |
| notifications | `*/5 * * * *` | `runNotifications()` | 45 seconds |

Redbark snapshot/drain share one concurrency group and existing domain lease. The unscheduled `/cron/realestate` route is a duplicate wealth call with a nonexistent job-table name in its error message; fold it into wealth, do not invent an eighth job.

## Move/reuse map

- Move `apps/api/app/cron/redbark/consumer/_lib/{dates,model,operations,page,planner,store,worker}.ts` into `apps/server/src/jobs/redbark`. Extract configuration/client creation from `server.ts` into an internal adapter. Retire HTTP `auth.ts`/`handler.ts`.
- Move merchant `_lib/{providers,store,worker}.ts` into the merchant job area. Preserve catalogue-first matching, paid quotas, environment model/cache authorization, and configuredFetch.
- Move GoldAPI provider; replace HTTP handler with an internal adapter. Retain reservation-before-paid-request, reporting-day uniqueness, and quota handling.
- Reuse package wealth/Stripe/notifications runners. Missing/disabled providers skip before paid work or store construction. Preserve Redbark API base URL constraints.
- Move `apps/api/scripts/enrich-merchants.mjs` operator command and update its imports/environment path; preserve filters, rounds, quotas and concurrency.
- Move API business tests. Replace HTTP-specific auth/route tests with adapter and administrator command tests. Merchant logo route test belongs under web. Old SQL tests using public/RPC contracts are not current stash-schema integration evidence.

## Durable scheduling and administration

Use allowlisted job IDs, dedicated schedule/run/lease tables and migration `0009` (check current list before claiming the number). Register migration, typed schema and explicit migration-list tests. Schedule stores enablement, five-field cron, timezone, optimistic version, next run and actor. Run stores trigger, timestamps, actor/request ID, status, bounded aggregate result, safe error code and fencing token/expiry. Lease groups prevent cross-process overlap.

Unique scheduled occurrence and manual actor/request IDs prevent duplicate enqueues. Claim due schedule and enqueue transactionally; coalesce missed occurrences to one pending run, then calculate next future time. Do not discard a pending Redbark snapshot because a drain holds its group. Never hold a DB transaction across provider calls.

Administrative control requests persist commands; they do not execute jobs over HTTP. Strict actions: configure (version/enabled/schedule/timezone), run (jobId/requestId), cancel (runId/requestId). Use current signed-session admin lookup, configured origin, CSRF, bounded body, private/no-store responses. Lock instance_config before rechecking role to serialize revocation, reuse 30/minute mutation limits and audit events. Manual execution is allowed when automatic scheduling is disabled but obeys provider enablement/quotas. Paginate and bound history.

## Runtime safety

- Begin only after successful migrations; stop claims in maintenance. Keep existing domain leases/checkpoints/quotas.
- Renew/fence leases using database time; abort on lease loss. Keep local guard until the underlying runner settles, even after timeout, to prevent overlapping ignored-abort work.
- Track completed/deferred/skipped/busy, partial/failed, cancelled/timed_out/interrupted honestly. A result with failed work is not successful just because its promise resolved.
- Cancellation is cooperative; never promise committed writes or sent notifications are undone. Do not blindly replay interrupted work; domain queues resume their own checkpoints.
- Retain/prune history independently of the notification job (which can now be disabled).
- Shutdown aborts and drains jobs before closing configured network and shared database pools.

## Verification and UI integration

Test persisted schedule edits/restart, invalid cron/timezone, concurrent dispatch, grouped overlap, duplicate manual requests, stale revisions, timeout/cancel/lease loss, recovery without burst replay, result sanitization, bounded history and shutdown order. Re-run preserved Redbark/merchant/metals/Stripe/wealth suites and current package queue/notification integrations.

Add Jobs to existing application settings controls in stage 08, preserving styling and access/conflict feedback. Update audit action labels and copy that currently says the API app runs notifications. Existing six bill-reminder baseline failures require investigation, not weakened expectations.

## Retirement references

After runners and UI migrate, remove `apps/api` and update Dockerfile, compose.yaml, docker/api-supervisor.mjs, docker/package-cron.mjs, docker/runtime.test.mjs, docker/.env.example, knip.json, scripts/optimize-images/index.mjs, root README and API documentation. Retire CRON_SECRET/CRON_ORIGIN and separate API port. Do not delete before the new runtime is verified.
