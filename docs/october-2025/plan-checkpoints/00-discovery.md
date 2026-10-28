# 00 - Discovery and baseline (2026-10-28)

Parent branch: `codex/october-platform`; plan ledger commit: `15c63e0`.

## Verified starting points

- Fastify lives in `apps/server`, not `apps/core`. It is a partially copied scaffold with placeholder PostgreSQL/setup checks, obsolete Redis/Timescale references, and Next.js scripts. It is not the production runtime yet.
- `apps/api/vercel.json` schedules Redbark enqueue hourly, Redbark drain every five minutes, merchant enrichment at minutes 2-59/5, metals daily at 00:05, wealth snapshots hourly at :15, Stripe every five minutes, and notifications every five minutes.
- `apps/api/app/cron/realestate/route.ts` is not scheduled and currently calls the same wealth snapshot function as the wealth job. Investigate before introducing duplicate work.
- `packages/database/scripts/migrations.mjs` already serializes transactional bootstrap/upgrades, records canonical checksums, and includes migrations 0001-0008. Reuse it instead of the unfinished `packages/setup/database/migrations` files.
- `packages/auth/bootstrap.ts` already uses an advisory transaction lock to prevent creating multiple initial administrators. Existing setup form validation differs from its password/email contract and must be reconciled without redesigning the wizard.
- Setup UI exists at `apps/web/app/(routes)/(unauthenticated)/setup`; its submit handler only logs the form. `/auth` remains the existing login page. Wire first-run routing and completion while preserving both designs.
- `packages/network` already implements configured DNS/cache/deadline behavior and exports `closeConfiguredNetwork`. Integrate its lifecycle instead of maintaining a second DNS implementation in core.
- Root `workers/` and `apps/pro/` are **separate Git repositories**, ignored by the open-source root repository. Commit worker changes inside the worker repository. Do not force-add proprietary code into the root repository. `apps/pro` has existing untracked user work; preserve it.

## Baseline evidence

- `pnpm --filter @repo/database test:migrations`: **passed, 8 tests**. Tests create isolated temporary databases and clean them up; no user database schema/data was modified.
- `pnpm --filter web typecheck`: **failed before implementation**. `packages/network/dispatcher.ts` references removed `Dispatcher.DispatchHandlers` with Undici 8; `packages/design-system/components/ui/autocomplete.tsx` passes unsupported `scrollbarGutter`/`scrollFade` props. Resolve compatibility with the actual installed APIs before final validation; do not suppress errors.
- `pnpm --filter web exec vitest run --maxWorkers=2`: **1512 passed, 8 failed, 24 skipped** before implementation. Six failures in `lib/notifications/bill-reminders.test.ts` receive no enqueue; two wealth read contract tests receive null recurrence arrays. Log: Windows Temp `stash-october-baseline-web-tests.log`. Investigate causes rather than weakening assertions.
- Docker Desktop was stopped. Started it hidden; `docker version --format '{{.Server.Version}}'` now returns `29.9.1` for context `desktop-linux`.
- Native PostgreSQL 18 client tools `pg_dump` and `psql` are installed. Database integration tests can reach the configured local database.

## Initial Pro audit findings (read-only)

Supabase project: `povjzlybledcbjhiqwup`. No customer/subscription records or secret values were queried.

- `public.instance.key` has a literal-text default that looks like a generator expression. Supply random credentials explicitly and replace that default safely; never accept the legacy literal as authentication.
- `public.user` has a nullable subscription FK but `product_key` has no subscription link. Add an explicit subscription relationship and database-enforced active-instance uniqueness.
- Several timestamp triggers run AFTER UPDATE while mutating NEW, so they do not persist timestamps; the backup trigger references a column absent from backup. Repair these in versioned migrations.
- Authentication/revocation must not use the existing cached Hyperdrive configuration (five-minute cache). Use uncached authorization queries/connection binding.
- Public/pro/storage policies are absent in the inspected schemas. Public tables have grants but RLS prevents direct access. Keep service credentials on workers only and explicitly secure new tables/functions.
- No usable Pro notification tables exist. A legacy notification function references missing relations. Implement a durable notification/outbox contract rather than calling it.

## Next

Stage 01 implementation is delegated to the core-foundation agent. Stage 02 migration inventory and the detailed Pro contract audit are read-only preparation. No worker deployment, schema migration, real notification, or production release has occurred.
