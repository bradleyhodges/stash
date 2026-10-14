# Credit-card minimum repayments

Credit-card liability forms use two equal-width fields within the previous minimum-payment slot: Percentage (3% initially) and an optional Baseline floor (40 in the liability currency initially). The cadence is monthly. Clearing the floor uses the percentage alone.

The shared calculation rounds to currency cents, takes the greater of percentage and floor, and caps the result at the balance owing. Reads use the effective balance, including linked bank balances. Unknown bank balances remain unavailable. Bank repayment terms cannot override a configured card rule.

The additive migration stores both terms and constrains the permitted debt type, range, precision, cadence and sync settings. It was applied to the configured Supabase project and checked against generated types. Existing fixed-payment cards adopt the defaults when edited and saved. Saved no-floor rules remain unset when an older client omits the new fields. Other debt types retain their fixed-payment controls. Monthly wealth history records the configured terms.

## Main implementation files

- `apps/web/app/components/wealth/forms/loan-fields.tsx`, `loan-values.ts`, and `apps/web/lib/wealth/loan-form.ts`: controls, defaults and submission.
- `packages/database/wealth/credit-card-minimum.ts`, `liabilities.ts`, `read.ts`, `schemas.ts`, and `types.ts`: calculation, validation and persistence.
- `packages/setup/supabase/migrations/20261014011741_credit_card_minimum_repayments.sql`: database columns and constraints.
- `packages/database/wealth/snapshot-details.ts` and `apps/web/app/components/wealth/history/snapshot-breakdown.tsx`: history terms.

## Validation completed

From `apps/web`:

```powershell
pnpm exec vitest run lib/wealth/credit-card-minimum.test.ts lib/wealth/loan-form.test.ts lib/wealth/loan-payoff.test.ts lib/wealth/budget-plan.test.ts lib/wealth/record-read.test.ts lib/wealth/snapshot-details.test.ts lib/wealth/liability-performance.test.ts lib/wealth/liability-logo.test.ts
```

Passed: 8 files, 87 tests.

```powershell
$env:NODE_PATH='C:\Users\bradley\Projects\stash\node_modules\.pnpm\@tailwindcss+postcss@4.3.3\node_modules'
node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.components.config.mts lib/components/credit-card-fields.test.tsx lib/components/wealth-history.test.tsx
```

Passed: 2 files, 6 tests. Browser verification confirmed the credit-card defaults, equal-width alignment, hidden cadence, and ordinary fixed-payment controls for a personal loan. The unsaved test form was cancelled.

From `packages/database`:

```powershell
pnpm exec tsx --conditions=react-server tests/credit-card-minimum.integration.ts
```

Passed before and after applying the migration: persisted defaults, changing balances, optional floor, monthly cadence, idempotent retry, ownership, database constraints and changing debt types. All test data was rolled back.

`pnpm typecheck` in `apps/api` passed. Scoped Biome checks completed with two existing unused-parameter warnings in `LoanAccountSelectField`; `git diff --check` passed.

## Existing full-check failures

- `pnpm typecheck` in `apps/web`: five existing `LoanFields` fixture errors in `lib/components/liability-performance.test.tsx` (missing account-control props).
- `pnpm --filter @repo/database typecheck`: eight existing holiday/suburb compiler errors for tables absent from the generated schema.

No production build or deployment was performed for this change.
