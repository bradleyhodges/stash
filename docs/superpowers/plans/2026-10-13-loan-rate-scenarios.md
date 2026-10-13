# Loan Rate Scenarios Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. The user authorised continuous implementation on the current primary branch.

**Goal:** Replace indefinite rate extrapolation with transparent historical scenarios and more faithful repayment timing.

**Architecture:** Pure tested rate-history and amortisation modules feed the existing owner-scoped performance endpoint. The endpoint loads a cached public benchmark with a bundled fallback. Chart options and accessible details consume explicit scenario results.

**Tech Stack:** Existing TypeScript, node:test/Vitest, Next.js server fetch cache, ECharts. No new production dependency.

## Task 1: Official rate history

- [ ] Add `packages/database/wealth/rate-history.ts`, `rate-history-data.json`, `tests/rate-history.test.ts` and `scripts/update-rate-history.mjs`.
- [ ] Export `RateHistoryData` with `sourceUrl`, `publishedAt`, `retrievedAt`, `series: { ownerOccupier: { id, label, points: {date,rate}[] }, investor: ... }`; `parseRbaRateHistory(csv, retrievedAt)` validates the source CSV, unique chronological complete months, percent units and exact series IDs. Export `bundledRateHistory`.
- [ ] Capture official RBA F5 data from 2010 onward. Fail atomically on malformed, missing, out-of-range or shortened data; never overwrite good data with a failed refresh. Test parser failure modes using small synthetic fixtures plus the real bundled table.
- [ ] Add `apps/web/lib/wealth/rate-history-server.ts`: fixed public URL, three-second timeout, daily Next fetch revalidation, small bounded body, parsed data with fallback to bundled history. Return `{data, source: 'live' | 'bundled'}`; log refresh failures through the existing observability helper without payloads.
- [ ] Verify parser tests and provide a one-year rolling holdout MAE comparison for constant vs capped linear extrapolation without future observations in the inputs. Commit the data module.

## Task 2: Repayment engine

- [ ] Add `apps/web/lib/wealth/loan-amortization.ts` and `.test.ts` with `simulateLoan({asOf,balance,annualRate,payment,frequency,nextPaymentDate?,extraMonthlyPayment?,rateChange?})`.
- [ ] Return `{points:{date,balance,interestRate}[],payoffDate,totalPayments,totalInterest,status:'projected'|'paid-off'|'not-repaying'|'beyond-horizon',assumedPaymentDate:boolean}`. Rate change ramps over the first 365 days, then is constant. Preserve monthly output plus exact payoff, independent of payment frequency.
- [ ] Accrue daily actual/365 interest, monthly posting, dated payments and separate monthly Budget extras. Handle clamped month anniversaries, invalid/past anchors, safe integer balances, partial final payments and fifty-year horizon; validate inputs and expose unavailable totals for non-payoff cases.
- [ ] Verify meaningful arithmetic/schedule tests and commit only this module.

## Task 3: Scenario integration

- [ ] Add `apps/web/lib/wealth/loan-rate-scenarios.ts` and tests for empirical rolling twelve-month shocks, sparse/invalid history, eligibility, date cutoffs and source freshness.
- [ ] Modify `liability-performance.ts` to call the repayment engine, retain the baseline contract, add scenario results/envelopes, rate-evidence metadata and acceleration savings. Update the performance route to load the cached benchmark in parallel with account inputs.
- [ ] Replace the old trend test with constant-baseline and historical-risk tests; verify `pnpm --filter web exec vitest run lib/wealth/liability-performance.test.ts lib/wealth/loan-rate-scenarios.test.ts lib/wealth/liability-performance-route.test.ts`.

## Task 4: Results and review

- [ ] Update `liability-chart-options.ts` and `liability-performance-details.tsx` with a future balance envelope, escaped tooltip ranges, source-linked assumptions and lower/current/higher-rate comparisons. Preserve the user's dirty chart component.
- [ ] Add component/chart tests, run focused tests and formatting, inspect typecheck limitations separately, and verify the live UI with a screenshot.
- [ ] Run spec and code-quality reviews, fix material findings, record validation and commit the completed integration.
