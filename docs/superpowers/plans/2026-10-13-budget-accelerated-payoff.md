# Budget accelerated payoff

## Design

Linked liability items retain their source payment and gain an optional monthly budget top-up. Apply changes the budget draft, Save persists it, and Cancel restores the original plan. A Details / Accelerated payoff tab pair keeps the existing form compact. Account choices use the existing Brandfetch-first BankLogo.

Use cached, owner-scoped loan details: current balance, lender minimum and ISO repayment frequency, annual lending rate, repayment type, maturity, original principal, offset flag and observation dates. Do not substitute original principal for current debt. The lender minimum and configured liability payment are distinct comparison scenarios. Extra monthly payments are added to the configured payment, converted to its cadence for budget totals.

Forecasts use monthly interest and monthly-equivalent payments at today's rate, exclude fees and offsets, and are estimates rather than bank instructions. Unsupported interest-only/revolving loans and missing inputs show an explanation. Payments below interest must never produce a fictitious payoff date. The maturity date is a comparison, not an artificial cutoff. Suggested 5%, 10% and 20% increases are selectable comparisons, not recommendations.

## Stage 1: data and calculations

- [x] Add regression tests for provider units/frequency, missing data, zero interest, partial final payment, non-amortizing loans and extra-payment savings.
- [x] Add a bounded pure forecast module and owner-scoped loan-detail read.
- [x] Add a constrained `budget_assignment.extra_monthly_payment` migration and optional validated API field; preserve the top-up for older clients.
- [x] Apply top-ups exactly once in the shared allocation engine and client draft; recompute expenses, remainder savings and percentages.
- [x] Default blank liability payees from their linked lender without replacing custom payees.
- [x] Verify persistence, ownership, rollback, backward compatibility and wire identifiers; commit.

## Stage 2: modal and verification

- [x] Add an account select renderer using BankLogo for both choices and selection.
- [x] Add a payoff tab with an Evil Charts line presentation, minimum/saved/proposed comparisons, suggestions and concise assumptions.
- [x] Preserve dirty-form guards across tab switches, Apply and Cancel; respect reduced motion.
- [x] Run focused Vitest and database integration tests, type checks, formatting and browser checks at desktop/mobile sizes; commit.

Use the existing tracked Evil Charts primitives with unfilled series for the payoff lines. Untracked ECharts components and other ongoing budget changes remain outside these commits.

## Verification

- Supabase migration applied as `20261013022244_budget_accelerated_payoff`.
- Payoff and budget allocation integration suites passed with all fixtures rolled back.
- 36 focused unit tests and 20 component tests passed; API typecheck passed.
- Web typecheck has four existing category-icon test errors from separate working changes; no payoff errors.
- Browser: decimal inputs, minimum/saved/proposed curves, selected/options account logos, dirty Close protection, Apply/reopen/Cancel, live allocation totals, 390px layout and reduced motion verified. No real budget changes were saved.
- Estimate assumptions checked against ASIC Moneysmart: https://moneysmart.gov.au/home-loans/mortgage-calculator and https://moneysmart.gov.au/home-loans/pay-off-your-mortgage-faster .
