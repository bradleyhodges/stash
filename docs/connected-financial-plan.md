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
| Categories, payment accounts, savings and per-pay set-asides | `packages/database/budget/allocations.ts` |
| Validated, atomic planning changes | `packages/database/budget/schemas.ts`, `write.ts` |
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

## Account assignments and savings allocations

Migration `20261009154535_budget_allocations.sql` adds `budget_assignment` and `budget_allocation`. It has been applied and recorded. Both tables have RLS enabled and direct access restricted to the service role; every application read/write checks ownership. The app transaction helper, owner lock and existing request ledger protect atomic updates and retries. No business-logic RPC was added.

- The Budget table shows category, optional merchant/payee, account, payment frequency and monthly average. Search and source/category/account filters change the rows, not the complete plan totals. The adjacent allocation chart switches between categories and accounts, grouping small slices for readability while keeping exact values in its legend.
- Employment and rent keep their receiving-account configuration in Income. Budget assignments add payment accounts for expenses and manual income. A loan's balance-tracking account is not assumed to pay its instalments. The user explicitly selects the debit account for each repayment. Account labels include the bank and masked ending; complete account numbers are not returned in this plan.
- Cash savings, emergency fund, holiday and investment presets are available to configure. Users can also add custom allocations. Modes are a fixed monthly amount, a percentage of current monthly income, or the remaining income after commitments and other savings. Only one enabled allocation can receive the remainder.
- A savings allocation can link to one active AUD goal. Contributions are capped at the goal's recorded remaining target and become zero when the target is reached. Each goal has at most one allocation; several allocations may use the same bank account. Planning a contribution never increases the goal's saved amount, creates an asset, or changes a bank balance.
- Savings reduce `monthlyUnallocated`, not `monthlyExpenses`. Goals show the same available money and planned contributions. FIRE retains income minus consumption as its investment capacity; earmarking savings is not additional consumption. Existing wealth and source mutations invalidate the shared plan, including goal progress changes.
- The per-pay plan divides shared expenses in proportion to active income. An expense can instead be funded entirely by a selected income source. Savings use each source's remaining positive capacity after those commitments. A source-specific shortfall remains visible; money is not silently borrowed from a different source. Rows are grouped by destination account, distinguishing **Keep here** from **Transfer**. Unassigned accounts retain their amounts in an explicit setup row.
- Monthly fractional cents from annual bills are reconciled to the summary with largest-remainder apportionment. Each income source's total is converted to its pay frequency once, then distributed across destination rows to conserve cents. This is a regular set-aside estimate, not a schedule of exact bill dates. Weekly and fortnightly month lengths still require reviewing Bills and current balances.
- Missing source amounts, unavailable linked goals and missing funding sources suppress claims of money being available. AUD is the supported allocation currency; foreign source values remain disclosed and excluded.

The page only suggests transfers. It does not create standing orders, send money or assume the user's preferred destinations. Existing financial records were not assigned or changed automatically.

### Allocation verification — 10 October 2026

- `pnpm --filter web test`: 247 unit tests and 67 component tests passed (314 total). Coverage includes source/currency lifecycle, fixed/percentage/remainder savings, goal caps, explicit/shared funding, fractional cents, masked form submissions, account/goal ownership, request validation and cache refreshes.
- `pnpm --filter web typecheck` and `pnpm --filter api typecheck`: passed.
- `STASH_NEXT_DIST_DIR=.next-verify-polish pnpm --filter web exec next build`: passed. Existing `metadataBase` warnings remain.
- From `packages/database`, `pnpm exec node --conditions=react-server --import tsx tests/budget-allocations.integration.ts`: passed. Exercises employment, rental, liability and manual budget assignments, cross-owner rejection, active/archived sources, currencies, goal links, uniqueness and idempotency. Confirms RLS/grants and rolls back all fixtures.
- Browser checks: current income and loan data, category/account controls, uniquely identified accounts, account filtering with stable totals, preset setup, and the scrolling form at 390 × 844. Browser forms were cancelled without changing the user's finances.
- Accounts page unchanged. Concurrent API cron and shared input edits are excluded from this commit.
