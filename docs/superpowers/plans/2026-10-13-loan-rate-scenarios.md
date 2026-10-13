# Loan Rate Scenarios Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. The user authorised continuous implementation on the current primary branch.

**Goal:** Replace indefinite rate extrapolation with transparent historical scenarios and more faithful repayment timing.

**Architecture:** Pure tested rate-history and amortisation modules feed the existing owner-scoped performance endpoint. The endpoint loads a cached public benchmark with a bundled fallback. Chart options and accessible details consume explicit scenario results.

**Tech Stack:** Existing TypeScript, node:test/Vitest, Next.js server fetch cache, ECharts. No new production dependency.

## Task 1: Official rate history

- [x] Add `packages/database/wealth/rate-history.ts`, `rate-history-data.json`, `tests/rate-history.test.ts` and `scripts/update-rate-history.mjs`.
- [x] Export `RateHistoryData` with `sourceUrl`, `publishedAt`, `retrievedAt`, `series: { ownerOccupier: { id, label, points: {date,rate}[] }, investor: ... }`; `parseRbaRateHistory(csv, retrievedAt)` validates the source CSV, unique chronological complete months, percent units and exact series IDs. Export `bundledRateHistory`.
- [x] Capture official RBA F5 data from 2010 onward. Fail atomically on malformed, missing, out-of-range or shortened data; never overwrite good data with a failed refresh. Test parser failure modes using small synthetic fixtures plus the real bundled table.
- [x] Add `apps/web/lib/wealth/rate-history-server.ts`: fixed public URL, three-second timeout, daily Next fetch revalidation, small bounded body, parsed data with fallback to bundled history. Return `{data, source: 'live' | 'bundled'}`; log refresh failures through the existing observability helper without payloads.
- [x] Verify parser tests and provide a one-year rolling holdout MAE comparison for constant vs capped linear extrapolation without future observations in the inputs. Commit the data module.

## Task 2: Repayment engine

- [x] Add `apps/web/lib/wealth/loan-amortization.ts` and `.test.ts` with `simulateLoan({asOf,balance,annualRate,payment,frequency,nextPaymentDate?,extraMonthlyPayment?,rateChange?})`.
- [x] Return `{points:{date,balance,interestRate}[],payoffDate,totalPayments,totalInterest,status:'projected'|'paid-off'|'not-repaying'|'beyond-horizon',assumedPaymentDate:boolean}`. Rate change ramps over the first 365 days, then is constant. Preserve monthly output plus exact payoff, independent of payment frequency.
- [x] Accrue daily actual/365 interest, monthly posting, dated payments and separate monthly Budget extras. Handle clamped month anniversaries, invalid/past anchors, safe integer balances, partial final payments and fifty-year horizon; validate inputs and expose unavailable totals for non-payoff cases.
- [x] Verify meaningful arithmetic/schedule tests and commit only this module.

## Task 3: Scenario integration

- [x] Add `apps/web/lib/wealth/loan-rate-scenarios.ts` and tests for empirical rolling twelve-month shocks, sparse/invalid history, eligibility, date cutoffs and source freshness.
- [x] Modify `liability-performance.ts` to call the repayment engine, retain the baseline contract, add scenario results/envelopes, rate-evidence metadata and acceleration savings. Update the performance route to load the cached benchmark in parallel with account inputs.
- [x] Replace the old trend test with constant-baseline and historical-risk tests; verify `pnpm --filter web exec vitest run lib/wealth/liability-performance.test.ts lib/wealth/loan-rate-scenarios.test.ts lib/wealth/liability-performance-route.test.ts`.

## Task 4: Results and review

- [x] Update `liability-chart-options.ts` and `liability-performance-details.tsx` with a future balance envelope, escaped tooltip ranges, source-linked assumptions and lower/current/higher-rate comparisons. Preserve the user's dirty chart component.
- [x] Add component/chart tests, run focused tests and formatting, inspect typecheck limitations separately, and verify the live UI with a screenshot.
- [x] Run spec and code-quality reviews, fix material findings, record validation and commit the completed integration.

## Validation record

- 94 focused web tests passed across amortisation, rate scenarios, refresh fallback, performance calculations, authenticated route and chart options. Seven database parser/download/updater tests and fifteen component tests passed. Biome checks passed for the feature files.
- The full web TypeScript check reports five unrelated diagnostics: an in-progress `tabindex` attribute in `liabilities-table.tsx`, and four existing budget-category icon test errors. It reports no errors in this feature. A full production build was not asserted.
- Live desktop and 390px mobile checks verified the shaded band, three-case comparison, Budget savings, publication date and source link. Mobile comparison cells fit without horizontal overflow. Screenshots were saved outside the repository; no financial records were changed during verification.
- Spec and quality reviews passed after a regression fix: a numerically truncated, nonzero scenario now stops the envelope instead of carrying an unavailable future balance forward. The UI explains the twelve-month shading limit for cases without a payoff date.
- The user's concurrent chart rename, tooltip swatches, table and layout edits remain separate from this feature's commits.

## Reproducible historical diagnostic

Run `node scripts/audit-rate-history.mjs`. The bundled RBA release is dated 8 October 2026. With at least 24 prior monthly observations, predict twelve months ahead at each origin using either the current rate or the old expanding-history linear slope capped at ±2 percentage points per year. Only observations through each origin enter its prediction.

| Series | Origins | Current-rate MAE | Old trend MAE |
| --- | ---: | ---: | ---: |
| Owner-occupier | 165 | 0.560727 pp | 0.591716 pp |
| Investor | 98 | 0.729388 pp | 0.779559 pp |

This supports the simpler baseline in these samples. It does not establish future forecast accuracy: windows overlap, historical rates use the current published vintage, and the series are market benchmarks rather than individual borrower rates. Scenarios are sensitivity cases, not probability intervals.

Refresh the bundled fallback with `pnpm --filter @repo/database exec tsx ../../scripts/update-rate-history.mjs`. The live endpoint separately revalidates the public source daily. Reviewed source series are standard variable housing rates; discounted series with the June 2019 reporting break are excluded.
