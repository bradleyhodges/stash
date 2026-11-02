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

1. Preserve currency in persisted amounts. Add a new immutable bootstrap
   migration after 0015; never edit earlier migration SQL/checksums.
   - Budget allocations need their own currency (legacy rows remain AUD),
     currency-scoped preset/remainder uniqueness and same-currency account/goal
     validation. Existing linked goals must retain ownership and currency checks.
   - Planning assumptions need a currency so a default change cannot silently
     relabel saved annual income/expenses. Prefer separate saved assumptions per
     user and currency; inspect legacy SQL functions before changing the key.
   - Update Drizzle metadata and compatibility table types with the migration.
     Test upgrade preservation, independent currencies, constraints, repeat
     startup and recovery from an older trusted migration prefix.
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

## Discovery pointers

- Instance default exists: `stash.instance_config.currency`; its current schema
  accepts ISO currencies and its runtime cache is in `instance-config/index.ts`.
  No per-user reporting-currency preference exists in wealth preferences.
- Allocation records/uniqueness: `budget_allocation` in `drizzle/schema.ts`,
  `budget/plan-inputs.ts`, `budget/write.ts`, `budget/allocations.ts`.
- `wealth_planning` currently has a user-only primary key, with read/write in
  `wealth/read.ts` and `wealth/planning.ts`. Bootstrap SQL also contains legacy
  wealth functions referencing this table; verify their current use/contracts.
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
