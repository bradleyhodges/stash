# Combined income plans

The income selector adds “All sources, each fortnight” and “All sources, each month”. Fortnightly is the default. Preferences > Budget items > Default income plan can save either combined option or an individual income source.

Combined plans normalize eligible income, bills and savings to the selected period. Explicitly funded bills are included once. Monthly cents and per-period rounding use the existing reconciliation logic. An unavailable preferred income falls back to the combined fortnightly view.

When eligible income arrives in multiple accounts, an alphabetically sorted “Paying from” selector occupies the receiving-account position. Its selected account determines “Keep here” versus “Transfer”. A single receiving account retains “Arrives in”. This remains a planning view; it does not initiate transfers.

## Design direction

Use the user's supplied screenshot and explicit instruction to retain this box's design. ENERGY 1 / RHYTHM 1 / MOTION 1: preserve the existing typography, spacing, account labels, transfer badges and amount hierarchy. Reuse the current select component for both new controls. No new visual assets, colors, animations or dependencies.

## Implementation

- `packages/database/budget/payday-options.ts` and `allocations.ts`: eligible sources, combined periods, receiving accounts and allocation calculations.
- `apps/web/app/components/wealth/budget/payday.tsx`: combined selections and conditional paying account.
- `apps/web/app/components/settings/preferences/budget-preferences.tsx`: saved default with existing loading, error and pending-save behavior.
- Budget editor types, schemas, read/write and identifier conversion: owner-checked preference persistence without overwriting other settings or invalidating open drafts.
- `20261014020005_budget_payday_default.sql`: additive default and validation constraint. Applied to the configured Supabase database; generated column types verified.

## Validation

From `apps/web`:

```powershell
pnpm exec vitest run lib/wealth/budget-allocations.test.ts lib/wealth/budget-editor.test.ts lib/wealth/budget-identifiers.test.ts lib/wealth/budget-read.test.ts lib/wealth/budget-route.test.ts
```

54 tests passed. The new combined-plan cases first failed against the existing implementation, then passed after implementation. Coverage includes mixed cadences, explicit funding, savings, cents reconciliation, missing sources, receiving accounts, public identifiers and preference validation.

```powershell
$env:NODE_PATH='C:\Users\bradley\Projects\stash\node_modules\.pnpm\@tailwindcss+postcss@4.3.3\node_modules'
node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.components.config.mts lib/components/budget-payday.test.tsx lib/components/budget-preferences.test.tsx lib/components/budget-editor.test.tsx
```

51 component tests passed across the final focused runs: 42 budget-editor regressions and 9 payday/preferences tests. Payday routing tests use a native-select test adapter; the preferences test exercises the shared select. Coverage includes account switching, returning to an individual source, shared accounts, saved defaults, removed sources, empty income, save failures and pending controls.

From `packages/database`:

```powershell
pnpm exec tsx --conditions=react-server tests/budget-payday.integration.ts
```

Passed before and after applying the migration. Covers defaults, partial updates, idempotent retry, preserved draft revision, ownership, expense/foreign-currency/archived-source rejection and database constraints. Fixtures rolled back.

`pnpm typecheck` in `apps/api` passed. `pnpm typecheck` in `apps/web` reports only the five existing missing-prop errors in `lib/components/liability-performance.test.tsx`. No production deployment or full production build was performed.

## Browser checks

- Combined fortnightly and monthly selections update income and set-asides; monthly totals match the overview.
- Returning to Credit Corp Group Limited restores the individual income amount and existing receiving-account presentation.
- Keyboard arrows and Enter change the selected period.
- Preferences saves monthly, and reopening Budget uses monthly. Fortnightly was subsequently restored and confirmed saved.
- No browser console errors were recorded during these checks.
- At a 390px mobile viewport, the document width was 375px with no horizontal overflow. The new default control and combined-income selector fit and remained readable. The desktop viewport was restored.

Multi-account routing is covered by component tests. The user's current eligible income sources share one receiving account, so the live page correctly retains “Arrives in”.

## Scoped antislop delivery gate

- Function and data PASS: both combined choices, saved preferences, keyboard selection and fallback states are backed by the tests and live checks above. Displayed amounts come from the user's plan.
- Layout PASS: the existing box structure, typography, transfer rows and totals remain intact; desktop and 390px layouts were inspected. New controls reuse the existing select and account-label components.
- Purpose and direction PASS: the supplied screenshot is the design reference. The new account selector resolves which account retains allocated money; the preference chooses the initial view. No decorative elements were introduced.
- Copy and comments PASS: new text describes the controls directly. The only new explanatory comment records the unavailable-source fallback. No placeholders, decorative comments, speculative claims or new assets were added.

Scoped Biome checks and `git diff --check` passed. Unrelated edits to the budget item list and the existing untracked design-system component are excluded from this change.
