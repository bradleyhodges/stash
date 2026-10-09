# Connected financial plan

Budget, Bills, Goals, financial-independence scenarios and bill reminders share the same source projection. There is no synchronisation job copying employment, rent or liabilities into `budget`.

## Where to change behaviour

| Responsibility | Repository location |
| --- | --- |
| Authenticated, uncached endpoint | `apps/web/app/api/budget/plan/route.ts` |
| Complete owner-scoped service-client queries | `packages/database/budget/read.ts` |
| Source inclusion, monthly averages and missing-data handling | `packages/database/budget/compose.ts` |
| Calendar recurrence and schedule coverage | `packages/database/budget/schedule.ts` |
| Shared client query | `apps/web/lib/wealth/budget-plan.ts` |
| Source forms and persisted schedule dates | Employment form; wealth `LoanFields`; income/wealth repositories |
| Bill-reminder consumer | `packages/notifications/worker.ts` |

All reads are bounded and paginated to completion. Totals do not depend on the visible table page or filters. Each query scopes ownership explicitly because a service client bypasses RLS. Employer names may be shared only when referenced by the caller's employment. Rental properties must be active and owned by the caller. Bank balances come from cached tables; there are no Redbark requests or budget RPCs.

## Amounts and lifecycle

- Employment uses net pay per pay cycle. Gross salary, bonuses and employer super are not added as disposable income. Pay cycles annualise to 52, 26, 13, 12, 6 or 24 payments as appropriate.
- Rental agreements supply rent before costs and tax. Their start and end dates apply. Costs are separate commitments; receipt assignments and Stripe payouts are not extra planned income.
- Each liability supplies its configured repayment once. Property splits are independent liabilities; an asset link does not add another copy. Known zero balances are excluded. A missing cached balance does not remove an otherwise configured repayment.
- Manual budget entries cover everyday expenses, bills and other income. Vehicle running-cost links reference those existing entries rather than creating extra costs. Existing manual entries are retained; users should archive ones that duplicate an automatically included source.
- Current monthly averages respect source start/end dates. Upcoming and ended sources are retained for dated calendar calculations. Ended employment without an end date does not supply ongoing income; leave/unknown statuses require review.
- Missing net pay or repayment amounts suppress the available-money figure. Unknown legacy repayment frequencies require correction instead of being silently treated as monthly. Foreign amounts are listed but excluded from AUD totals.
- Monthly averages are rounded only at summary boundaries. Calendar totals instead sum actual scheduled occurrences within the selected dates. They can differ in months containing three fortnightly payments.
- Goals display the shared remaining monthly amount, not an allowance per goal. They earmark existing savings and do not create assets. FIRE uses the current annualised plan by default, with an explicit manual scenario override. It does not forecast future salary changes, loan payoffs or rental tax automatically.

## Dates

Migration `20261009151220_budget_source_schedules.sql` adds nullable `employment.next_pay_date` and `liability.next_payment_date`. Both dates are configurable at their source. Older clients that omit them preserve existing dates; explicit null clears them.

Fortnightly/four-weekly/two-monthly phase requires an anchor. A weekday or job start date is not enough to invent one. Existing weekly weekdays use Monday=0. Monthly and twice-monthly pay can use configured calendar days. Short months clamp to their last day, while later months restore the configured day; two payments landing on one day remain two payments. Missing dates are disclosed in Bills and do not prevent valid monthly averages in Budget.

## Verification

- `pnpm --filter web test`: amount/lifecycle/currency/recurrence/ownership-route coverage, full-list totals, calendar edge cases, source-cache invalidation and UI filtering.
- `pnpm --filter web typecheck` and `pnpm --filter api typecheck`.
- From `packages/database`: `pnpm exec node --conditions=react-server --import tsx tests/budget-plan.integration.ts`. Compares existing plans to independent read-only SQL and runs persistence/ownership fixtures inside a rolled-back transaction. Requires the existing server-only environment configuration.
- Build with `STASH_NEXT_DIST_DIR=.next-verify-polish` to keep the active development build separate.
- Browser checks cover the populated Budget, rental-source navigation, missing-schedule disclosure, connected planning values and responsive layout. No real financial records or notification recipients are changed during verification.

### Results — 9 October 2026

- 226 unit tests and 61 component tests passed (287 total), including mixed-owner reads across more than one database page, source invalidation, month-end recurrence and twice-monthly payments sharing a date.
- Both application type checks, the isolated production build, targeted Biome checks and whitespace checks passed. The build retains the existing `metadataBase` warning.
- Existing plan totals were verified with independent read-only SQL. Ownership and schedule persistence fixtures passed and were rolled back.
- The additive schedule migration was applied and recorded in migration history. Existing financial records were not altered.
- Browser checks confirmed stable totals while filtering, source navigation, shared Goals amounts, exact annual planning values and manual scenario overrides. Phone layout was checked at 390 × 844.
- Accounts remains unchanged. Concurrent input-component and API cron edits are excluded from this change.

Payment dates remain optional: missing dates are surfaced in the calendar rather than inferred. Everyday spending and property tax/cost allowances must still be configured; the unallocated amount is not a guarantee of available savings. No live notification delivery or deployment was performed.
