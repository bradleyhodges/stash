# AUD, NZD and USD support

## Calculation foundation — completed 2026-11-02

Budget composition, portfolio totals, bank inclusion in snapshot details,
cash-flow aggregation and historical trend selection now accept an explicit
reporting currency. Omitted arguments retain AUD. Other currencies remain
separate; no exchange rate is invented and historical observations are never
relabelled. Coverage/missing-balance flags now describe only the included
currency, rather than an unrelated unavailable foreign account.

This first slice deliberately does not change runtime defaults. Readers,
persistence and UI must be wired together in subsequent coherent stages.

Executed checks:

- New mixed-currency tests reproduced the existing AUD-only calculations and
  foreign-balance coverage bug, then passed for each of AUD, NZD and USD.
- Focused calculation suite: 60 tests passed across six files.
- Entire web unit suite: **1,546 passed, 24 skipped, zero failures**.
- `pnpm --filter web typecheck` and `pnpm --filter @repo/database typecheck`:
  pass. Two pre-existing recurrence test calls were missing required request
  IDs; corrected separately and the rollback-only integration test passed.
- Scoped Biome on all nine changed files: zero findings.

## Remaining implementation stages

1. Persistence schema is now prepared (details below). Still connect currency to
   the allocation command/DTO, account/goal validation and planning command/DTO.
2. Resolve reporting currency from effective instance configuration and use it
   throughout budget/allocation/payday reads and writes, cash-flow selection,
   wealth reads and automatic/manual snapshots. Keep environment overrides
   authoritative and avoid exposing/decrypting secrets merely to read currency.
   Prevent requests from mixing a changed configuration with previously loaded
   unlabeled amounts. Preserve explicit source-record currencies.
3. Connect setup/settings and financial forms to AUD/NZD/USD, AUD default.
   Replace hard-coded AUD filters/labels in budget, goals, assets, investments,
   charts and planning. Honor edited-record currency over creation defaults.
   Keep Australian tax/super rules explicitly Australian; no NZ/US tax engine.
4. Validate mixed-currency persistence, UI rendering and default changes, with
   existing AUD regressions, complete type checks and appropriate browser checks.

## Persistence foundation — completed 2026-11-02

New immutable migration `0016-plan-currencies.sql` tags existing allocations and
planning assumptions as AUD even when the instance is configured for USD.
Allocation preset/remainder uniqueness now includes currency; planning uses a
user-and-currency primary key. Ownership foreign keys, RLS and grants remain.
Drizzle schema and compatibility table types agree with these changes.

The legacy `wealth_command` and `wealth_state` SQL functions remain available and
preserve their AUD-only behavior. Their trusted definitions are included in the
new migration, with only the planning conflict target/read filter changed. No
historical migration source/checksum was edited. Current TypeScript planning
reads/writes also retain AUD until the runtime and UI currency stage is connected.

Validation: all **14 migration integration tests passed** against disposable
PostgreSQL databases, including old-prefix reconstruction/upgrade, data
preservation, separate NZD/USD rows, duplicate savings choices, invalid currency,
legacy SQL calls, repeat startup and retained RLS/runtime grants. Database and web
type checks pass; scoped Biome reports zero findings.

Post-migration follow-up: 19 focused read/schema tests pass after updating the
native planning fixture with explicit AUD and NZD rows. The real reconstruction
integration also passes **12 tests**, including restricted staging, rollback,
constraints, cancellation and a 10,000-transaction copy (1.933 seconds for the
measured copy, 5,174 transactions/second on this workstation). Disposable test
databases were removed by the test cleanup.

Restarted the existing local development supervisor through its source watcher.
The automatic migration succeeded. HTTPS `/_core/startup/status` reports ready,
100%, all four tasks complete and **16 of 16 updates checked**. Portless remains
at `https://web.stash.localhost`; no local business amounts were changed.

## Discovery pointers

- Instance default exists: `stash.instance_config.currency`; its current schema
  accepts ISO currencies and its runtime cache is in `instance-config/index.ts`.
  No per-user reporting-currency preference exists in wealth preferences.
- Allocation records/uniqueness: `budget_allocation` in `drizzle/schema.ts`,
  `budget/plan-inputs.ts`, `budget/write.ts`, `budget/allocations.ts`.
- `wealth_planning` now has a user-and-currency primary key. The TypeScript
  reader/writer in `wealth/read.ts` and `wealth/planning.ts` still explicitly use
  AUD. The new migration preserves legacy SQL function behavior separately.
- `wealth/schemas.ts` still requires `reportingCurrency: z.literal("AUD")`;
  update it with the readers. Type interfaces already accept a currency string.
- Public browser identity lives in `apps/web/app/context/instance-config.tsx`,
  supplied by `app/components/layout/index.tsx`; it does not yet include currency.
  The admin config mutation refreshes the layout but must also invalidate the
  relevant financial queries when the default currency changes.
- Settings currently offers all ISO currencies, whereas the shared supported
  currency catalogue lists only AUD. Preserve existing record currencies and
  avoid silently relabelling other configured quote currencies during cutover.
- Snapshot uniqueness already includes currency. `wealth/snapshots.ts` and
  `wealth/jobs.ts` still hard-code AUD. Snapshot details now accept currency.
- `transactions/insights.ts` still selects AUD before aggregation.
- `budget/payday-options.ts`, `apps/web/lib/wealth/budget-editor.ts`, form
  defaults and many display components still hard-code AUD.
- Repository migration runner is `scripts/migrations.mjs`, not Drizzle Kit's
  generated initial schema workflow. Drizzle skill check: installed revision12,
  matching the current skills. Do not generate/reapply a replacement baseline.

The broader goal remains active. Keep the local Portless development instance
running and preserve unrelated user changes. `open-matching.md` remains excluded.
