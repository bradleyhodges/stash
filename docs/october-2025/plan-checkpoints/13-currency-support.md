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

1. Backend readers, commands and snapshots are complete (runtime stage below).
2. Public currency context, shared form defaults and report cache isolation are
   connected (browser foundation below). Finish the individual financial screens.
   Replace hard-coded AUD filters/labels in budget, goals, assets, investments,
   charts and planning. Honor edited-record currency over creation defaults.
   Keep Australian tax/super rules explicitly Australian; no NZ/US tax engine.
3. Validate UI rendering and default changes, with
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

## Runtime currency stage — completed 2026-11-02

`instance-config/currency.ts` reads only the public currency column, with a bounded
query and explicit environment precedence. It does not load/decrypt credentials.
Transaction reads hold a share lock on the configuration row. Empty or invalid
overrides fail clearly instead of falling back to another currency.

Budget, payday routing, cash flow and wealth readers now use that currency.
Allocation commands/DTOs carry currency, validate accounts and goals, and scope
preset/remainder uniqueness accordingly. Existing allocations cannot be relabelled.
Planning commands save separate assumptions per currency. Omitted currency remains
AUD without adding a field to the parsed command, preserving old idempotency ledger
bodies and preventing a changed default from reinterpreting an older form.

Manual/automatic snapshots retain per-currency identities and details. A completed
snapshot job does not delay a new currency's capture behind the failure cooldown.
Cash-flow major-unit conversion uses the selected currency's minor-unit precision.

Executed validation:

- Full web unit suite: **1,563 passed, 24 skipped, zero failures**.
- Three rollback-only PostgreSQL integration scenarios in
  `tests/reporting-currency.integration.ts`: pass. Cover separate saved assumptions,
  allocations, account/goal ownership and currency checks, legacy retry bodies,
  matching payday sources, same-day snapshots, monthly upgrades and environment
  precedence. Command: `pnpm exec tsx --conditions=react-server --env-file=.env
  --test tests/reporting-currency.integration.ts` from `packages/database`.
- Full server suite: **390 passed, one Windows symlink skip, zero failures**.
  Includes reporting-currency job selection/capture and cancellation regressions.
- Database and web type checks pass. Scoped Biome: 23 files, zero findings.
- HTTPS Portless startup status reports ready. No user settings or financial
  records were committed by the integration fixtures.

UI defaults, labels and currency-aware query caches remain to be implemented;
do not treat this backend stage as complete end-to-end currency support.

## Browser currency foundation — completed 2026-11-02

Authenticated layout exposes the effective public currency. Wealth, Budget and
cash-flow query keys include it. A successful currency-setting change cancels old
reads and marks all report currencies stale before refreshing the layout; stale
requests cannot overwrite the replacement data. Reports use their returned currency
when the remaining display stage is connected.

Shared CurrencyField uses the edited record or installation default and pins it
for the open form session. Entry-dialog money controls also retain their session
currency. Later forms pick up a changed default. The shared supported catalogue
now lists AUD, NZD and USD without removing existing ISO record currencies.

Validation: web typecheck passes; 28 changed files pass scoped Biome. Eleven
focused component checks and two query-hook checks pass. The first complete
component run passed 716 tests and timed out in two existing five-second cases;
all 57 cases in those files plus the new currency/mutation cases pass with two
workers. The complete two-worker rerun passed all 718 tests with no failures or
skips (`pnpm exec vitest run --config vitest.components.config.mts --maxWorkers=2`
from apps/web). Browser foundation commit: f479c7f.
The local authenticated dashboard was verified through HTTPS Portless, loaded
its real data and reported no browser errors. No settings were changed.

## Budget currency screens — completed 2026-11-02

Budget draft previews, balances, breakdowns, savings, payday transfers and bills
metrics use the returned plan currency. Other-currency records remain visible in
the table/calendar and are excluded from totals. Spending comparisons require
matching report currencies. New budget items use the draft's currency. Allocation
forms submit an explicit currency, pin it while open and restrict account/goal
choices to matching records. Existing legacy allocations remain AUD. Goal funding
is available for the matching reporting currency and formats the allocation's own
amount. Loan payoff slider labels use the loan currency.

Validation: 65 focused unit tests pass; 73 component tests across allocations,
editor, payday, payoff, save/navigation, calendar and bills currency pass. The first
allocation run exposed fixture identifier and select-lookup mistakes; corrected
fixtures use production-valid IDs and scope options through the control's
accessible relationship. All 11 allocation cases pass on the final rerun. Web
typecheck and scoped Biome (21 files) pass. No financial records/settings were
modified during validation. The real authenticated Budget overview loaded through
HTTPS Portless with no browser console errors after the external route repair
recorded in checkpoint11.

## Wealth and cash-flow reporting screens — completed 2026-11-02

Overview summaries/breakdowns, paged asset and investment metrics use the returned
reporting currency. Net-worth charts filter snapshots before connecting points,
and use the same currency for axes, latest value, changes and tooltips. Liability
charts initially prefer the installation default when matching loans exist;
explicit chart selections remain available separately.

Cash-flow totals, category/detail lists, coverage, empty states, chart axes,
tooltips, compact spending rings and Sankey labels use the response currency.
Amounts are never converted or combined across currencies. Existing calendar-date
semantics remain unchanged. Static server headings describe the reporting currency;
data-driven totals and history identify the actual code.

Validation: 54 component checks pass across overview, collection boundaries,
liability performance, mixed-currency report displays, cash-flow views/rendering
callbacks and wealth insights. An older collection fixture omitted the now-required
reporting currency; corrected it and reran all 11 collection cases successfully.
Sixteen presentation/transaction-insights unit checks pass. Web typecheck passes;
scoped Biome checks all 24 changed files with zero findings. Tests use three
currencies, retain per-record displays, and verify Budget declines mismatched
spending comparisons. Chart renderer mocks exercise actual series selection,
axis formatters and tooltip/diagram callbacks without depending on jsdom SVG layout.

Remaining screen groups:

- Forms: loan default, other-asset valuation fallback, employment currency input
  and any source-specific hard-coded AUD defaults.
- Planning: pin each scenario's currency; explicit FIRE planning currency on
  save and matching connected portfolio/budget currency; chart/table labels and
  lots. Keep the Australian tax calculator clearly AUD/Australia-specific.
- Settings: replace the old quote-only currency hint and AUD-only reports copy.

## Employment and liability form currencies — completed 2026-11-02

New manual loans capture the default for each editing session; existing loans and
explicitly linked bank accounts retain their own currency. The form now displays
that currency. Employment exposes the shared currency field instead of silently
submitting AUD, pins the creation default, and preserves edited records. Non-AUD
employment does not receive Australian tax/super defaults; saved legacy Australian
details remain intact. Existing bill-rule drafts also use the instance default
when neither a source nor transaction supplies a currency. This does not implement
the excluded open-matching contribution feature.

Validation: 43 component tests pass across income (18), loan autofill (7), and
existing bill matching (18). New coverage checks AUD/NZD/USD creation, an open
session surviving a changed default, reopening with the new default, linked
account priority, and saving an AUD employment while NZD is configured. Initial
test failures came from an optional-field label lookup, an asynchronous navigation
boundary and a duplicate fixed-AUD test mock; corrected those fixtures and all
18 income cases pass. Web typecheck and scoped Biome pass.

Next: ordinary/precious-metal asset defaults, including fixing the discovered
editor behavior that relabels an existing asset with a different quote currency.
Then planning, settings copy and the remaining broader-goal validation.

## Asset currencies and cached metal quotes — completed 2026-11-02

Ordinary assets use the instance creation default and keep it for the open form.
Choosing an explicit currency before selecting a metal retains that choice. Metal
editors pin saved-record currency, request a currency-specific authenticated cache,
and ignore mismatched quote responses. Purchase values and recorded history are
never relabelled by a changed default. The database now permits saving holdings
outside the current reporting currency and resolves only matching cached prices.
Daily provider jobs still request the configured currency; this change adds no
provider requests or quota consumption. Forms explain that distinction.

Validation: 19 component tests pass (14 metal/editor and five report-cache/shared
currency-field cases); 12 authenticated route/validation/error tests pass. The
real PostgreSQL precious-metals integration passes in one rollback-only transaction,
including quota, reservations, complete quotes, quantity history, stale-price
ordering, ownership and manual assets. Added a default-change regression: an NZD
holding still saves using its NZD quote after USD is configured; changing the
currency of recorded valuations remains rejected. All fixtures and configuration
changes were rolled back. Web/database typechecks and scoped Biome (10 files) pass.

Forms stage is complete. Next: planning scenario currencies and settings copy,
then the remaining notification/container/final acceptance work.

## Planning scenarios and settings copy — completed 2026-11-02

FIRE, loan and FIFO scenarios capture the reporting currency when opened and keep
it with their amounts. Inputs, charts, tooltips, result metrics and tables use that
currency. FIRE accepts connected budgets, tracked portfolios and saved assumptions
only when their currencies match; refreshes cannot relabel an existing draft.
Saves carry an explicit currency, while retries keep their request identity.
Manual scenarios remain available if connected reports are unavailable or change
currency. The page identifies its currency and explains a changed instance default.
Australian tax and super projections remain explicitly AUD-specific; foreign
scenarios do not silently apply Australian super assumptions. FIFO remains a local
gross-gain calculation without tax discounts. Settings now describe report/form
defaults and the absence of currency conversion accurately.

Validation: 20 component checks pass across planning workflows and chart callbacks,
covering AUD/NZD/USD, saved/manual assumptions, incompatible connected reports,
draft retention, FIFO and loan schedules, axes, tooltips and target labels. The 23
finance calculation and server-chart tests pass; web typecheck passes; scoped Biome
checks 33 files with no findings. Real authenticated Planning loaded through HTTPS
Portless, displayed connected FIRE data and rendered its chart/table. A local-only
3,000 balance / 100 monthly payment scenario produced 30 months and a paginated
schedule. Browser console had no errors; no financial records or settings saved.
Temporary verification tab closed. Full acceptance suites are next.

## Discovery pointers

## Final currency acceptance — 2026-11-02

At 0f347cf, the full web unit suite passed 1,576 tests with 24 intentional skips,
and the full component suite passed all 774 tests. Reports are local ignored files
`apps/web/.data/currency-acceptance-{unit,components}.json`.

The final syntax-tree audit inspected all 214 production `money(...)` calls.
It found two remaining implicit AUD labels: the Goals plan allowance and Super
summary. Both now use their response currency, including the Super caption.
The new NZD/USD regression cases failed before the fix and all seven report
component cases pass afterward. Web typecheck and scoped Biome pass. The only
remaining one-argument calls are in the explicitly Australian tax calculator.
This display-only follow-up does not change calculations, saved data or tax rules.

The production image at 0f347cf also built and passed the complete disposable
backup/restore smoke. That image precedes these two label corrections; it is not
claimed as a build of the later label fix. See checkpoint14 for runtime evidence.

- Instance default exists: `stash.instance_config.currency`; its current schema
  accepts ISO currencies and its runtime cache is in `instance-config/index.ts`.
  No per-user reporting-currency preference exists in wealth preferences.
- Allocation records/uniqueness: `budget_allocation` in `drizzle/schema.ts`,
  `budget/plan-inputs.ts`, `budget/write.ts`, `budget/allocations.ts`.
- `wealth_planning` has a user-and-currency primary key. TypeScript readers/writers
  and response schemas now support explicit currencies. Migration0016 preserves
  legacy SQL functions' AUD behavior separately.
- Public browser identity in `apps/web/app/context/instance-config.tsx` now
  includes currency. Financial queries and settings mutations are connected.
- Settings offers all ISO currencies; the shared supported catalogue now lists
  AUD/NZD/USD. Preserve existing record currencies and
  avoid silently relabelling other configured quote currencies during cutover.
- Snapshot capture/jobs, transaction insights, payday options, Budget editing,
  shared and source-specific forms, planning and report displays now use their
  report/record currency. Historical AUD defaults remain for compatibility.
- Repository migration runner is `scripts/migrations.mjs`, not Drizzle Kit's
  generated initial schema workflow. Drizzle skill check: installed revision12,
  matching the current skills. Do not generate/reapply a replacement baseline.

The broader goal remains active. Keep the local Portless development instance
running and preserve unrelated user changes. `open-matching.md` remains excluded.
