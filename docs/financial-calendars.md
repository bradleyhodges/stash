# Financial calendars

Stash uses `rrule` for bounded calendar projections, `date-holidays` for public/bank holiday guidance, and `simple-statistics` for recurring-payment medians. Invalid or nonfinite transaction amounts cannot become recurring suggestions.

## Location

Application settings contain `country` and `region`. Country uses the library's country code; region uses its state code or `STATE/REGION` for nested regions. The choices cover the full installed dataset. An empty country is explicitly unconfigured; no existing installation is silently assigned Australia.

The current account-creation flow is `pnpm --filter @repo/database db:create-admin`. Supply `STASH_COUNTRY` and, where applicable, `STASH_REGION` alongside administrator credentials. This records the first administrator's location atomically with account creation. There is currently no public signup screen. Subsequent users cannot change the singleton instance location; only administrators can save application settings. Deployments can override location using those same environment names.

The local instance was explicitly configured to `AU` / `WA`. That choice is not in the migration.

After updating date-holidays, run `node packages/database/scripts/holiday-locations.mjs` to refresh the client-safe location catalogue and run the coverage test. Holiday rules remain server-only. Results use a bounded 64-entry year cache. Regional weekends come from the runtime's CLDR week information; unsupported runtimes fail explicitly instead of assuming Saturday/Sunday.

## Payment guidance

Bills payment details show regional holidays and the next business date. Existing opt-in payment reminders mention an affected date and the next business day. Payment dates and amounts are never moved automatically. Guidance uses public/bank holidays, including observed dates and partial closures, plus regional weekends; it is not a promise of a bank's settlement timing. Local exceptions absent from the library and bank-specific processing arrangements still require checking with the provider.

Holiday queries accept dates from 1970 through 2079, within the library's documented calendar coverage. The next-business-day search stops after 31 days and fails explicitly if no result exists. Dates are civil dates, independent of server timezone.

## Recurrence

Budget forms accept comma-separated additional and skipped dates, capped at 100 each. Exclusions take precedence. Dates persist with the budget and round-trip through existing authenticated, owner-scoped writes. Legacy writes that omit exception fields preserve saved exceptions.

`packages/database/budget/recurrence.ts` exposes `recurrenceBetween`, `nextRecurrence`, and `recurrenceLines`. Queries are bounded to a year and advance old anchors to the relevant phase. RFC output retains the original anchor and includes RRULE/RDATE/EXDATE lines. These are recurrence properties for future calendar integration, not a complete downloadable calendar. The low-level ruleset can enumerate finite sets; callers must never enumerate an endless set without a bound.

Existing month-end clamping and twice-monthly payment slots remain intact. Additional dates use the budget item's existing amount. Budget average totals remain frequency-based; dated calendar totals include exceptions.

## Verification

- Holiday coverage tests enumerate every installed country, state and nested region; behavior tests cover WA, observed Christmas/Boxing Day, regional differences, regional weekends, year boundaries and invalid dates.
- Configuration integration tests use an isolated database and cover authorization, version conflicts and location validation/persistence.
- Recurrence tests cover clamping, leap dates, exception precedence, old anchors, RFC output and limits. A rollback integration exercises nonempty date arrays, replay and legacy-write preservation.
- Component tests exercise payment guidance, unavailable/unconfigured states, calendar dialogs and preferences.

Design: existing Stash settings and financial tables, ENERGY 1 / RHYTHM 1 / MOTION 1. Existing colors, typography, spacing and controls preserve the product's hierarchy. No visual assets or decorative treatments were added. Browser-wide responsive/theme verification remains blocked until existing next-config dependency build errors are resolved; component checks do not replace it.

Validation performed: 53 focused Vitest tests, 8 component tests, 6 holiday tests, 10 configuration integration tests, 7 migration tests, and the rollback recurrence integration passed. Scoped Biome reported zero findings. React Doctor reported 93/100 with the existing large configuration-field component warning. Independent review's stored-exception export finding was fixed and rechecked.

Full `pnpm --filter web build` is blocked by missing `@t3-oss/env-core/presets-zod`, `@t3-oss/env-nextjs` and `zod/v4` dependencies in `packages/next-config`. `pnpm --filter web typecheck` additionally reports existing `Dispatcher.DispatchHandlers` errors in `packages/network`. The existing `test:instance-config` unit suite has a product-key masking assertion inconsistent with the existing public product-key field; its other eight tests pass. These issues were not suppressed or changed by this work.
