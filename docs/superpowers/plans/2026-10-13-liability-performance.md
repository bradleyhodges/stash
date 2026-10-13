# Liability performance implementation plan

> For agentic workers: use subagent-driven-development for persistence, then review specification and code quality. The user explicitly requested direct work on the default branch and no questions.

**Goal:** Replace sample liability charts with complete portfolio history, budget-aware payoff estimates, and lender-synced terms with per-field manual overrides.

**Architecture:** Retain loan observations when the cached bank details/balance change, within the existing ingestion transaction. Read complete, bounded liability inputs independently of table pagination. A pure monthly model combines observed balances, inferred gaps, rate history and saved budget extras. Keep presentation and form state separate from database reads and calculations.

**Tech stack:** Existing TypeScript, PostgreSQL/Supabase, React Query, ECharts and form primitives. No new production dependencies.

## Decisions

- Default branch is `master` (origin/HEAD); work there without a feature branch.
- Loan start date is required for new or edited loans in the form. Existing loans without one remain readable and show a setup explanation rather than a fabricated start date.
- Optional, validated provider terms cover interest rate, original amount, repayment type, establishment/maturity dates, minimum instalment/frequency and fixed/variable rate type. Unsupported or missing provider values never overwrite valid manual values.
- Locked fields use provider terms; unlocking preserves the effective value as a manual value. Relocking immediately restores the available provider value. Authorization and currency are checked server-side.
- History uses recorded observations as anchors, estimates monthly gaps using interest-adjusted amortization between anchors, and labels estimates. Inferred past interest contributes only to a clearly labelled estimated lifetime cost.
- Future modelling starts at the current effective balance and uses scheduled monthly repayments plus the saved budget acceleration. Variable rates move yearly by the annualized observed percentage-point change, with a disclosed bounded rate assumption; fixed rates stay flat. Sparse history keeps the current rate.
- Current calendar year is projected; the dashed series connects to the preceding year. Historical tooltip provenance remains explicit. Monthly data is retained; annual ticks keep the compact chart readable.
- Unknown balances, missing setup, revolving credit, unsupported repayment types, and payments that cannot repay within 50 years have explicit unavailable states, never a fictional payoff date or finite lifetime total.
- Currency totals never mix currencies. Charts can select a currency when the portfolio has more than one.
- Original/current/lifetime bars are grouped, not stacked: these values are comparisons, not additive components. The lifetime estimate has diagonal hatching.

## Visual and motion read

Reading this as a personal-finance overview for the account owner, using Stash's existing compact metrics and chart language: ENERGY 1 / RHYTHM 1 / MOTION 1.

- Preserve the user's metrics layout and typography to keep the page familiar.
- A loan's colour persists across history and forecast so the connection is immediate.
- Gradient area fill makes outstanding debt visible without hiding other lines; dashed lines denote projections and hatching denotes estimated lifetime cost.
- Use brief state/hover feedback only. Respect reduced motion; no decorative entrances or loops.

## Tasks

- [ ] Add validated lender terms, per-field sync preferences and durable observations, with migration, DTOs, bounded complete reads and regression tests. Preserve old payload compatibility and user ownership.
- [ ] Add a pure monthly model and tests for zero interest, sparse history, observed anchors, rate trends, accelerated budgets, final partial payments, missing data and non-amortizing loans.
- [ ] Add required establishment date and accessible lock/link controls to shared loan fields and liability dialog; verify linked-account changes, unlock/relock and form submission.
- [ ] Replace chart fixtures with real analytics, chart provenance, gradient fills, patterned lifetime bars, useful summaries and complete loading/empty/error states.
- [ ] Run focused tests, relevant type checks, formatting, database integration and browser checks where available; review specification then code quality, resolve findings and commit coherent stages.

## Validation commands

- `pnpm --filter web exec vitest run lib/wealth/liability-performance.test.ts`
- `pnpm --filter web test:components`
- `pnpm --filter web typecheck`
- `pnpm --filter @repo/database test:liability-account-linking`
- Database integration tests use existing rollback fixtures; no production financial records are modified for testing.
- `pnpm exec biome check` for changed TypeScript files and `git diff --check` before each commit.

## Deployment

The schema migration must precede application deployment. Validate against an isolated database where possible and report deployment status separately from local implementation.
