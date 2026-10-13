# Data-informed loan projections

The user authorised implementation without questions and requested work in the existing primary branch. Preserve unrelated working-tree edits, especially the chart component.

## Decision

Replace indefinite linear interest-rate extrapolation with a current-rate conditional baseline and historical lower/higher-rate scenarios. A statistical trend is not a reliable decades-long forecast. Historical scenarios show affordability risk without attaching unsupported probabilities. Market-implied forwards could improve short horizons but require a reliable licensed feed; fitting a mean-reverting model to one short cycle would add unvalidated assumptions.

Use official RBA F5 standard variable housing lending rates (owner-occupier FILRHLBVS and investor FILRHLBVSI), not policy cash rates or discounted series affected by the June 2019 reporting break. Retain a checked-in monthly table with source, series identifiers, publication date and retrieval metadata. Refresh on the server through a bounded, daily cached request, with a tested bundled fallback. No credentials or database migration are necessary.

## Calculations

For explicitly variable AUD mortgages, take the last ten years of complete monthly rates at or before the calculation date. Calculate every consecutive twelve-month percentage-point change; use empirical 10th and 90th percentiles as stress-case changes, bracketing zero. If the loan has at least two years of sufficiently continuous actual rate observations, widen the benchmark cases to include its own empirical changes. Do not treat sparse observations as ten years of lender history. Ramp each change over twelve months and then hold that scenario rate constant. Bound rates to 0–100%. This is a conditional sensitivity analysis, not a calibrated prediction interval. Expose source coverage, sample count and freshness; never apply Australian mortgage benchmarks to foreign currency, revolving credit, interest-only or fixed-rate loans.

Calculate interest using actual elapsed days and actual weekly/fortnightly/monthly/quarterly/yearly payment dates. Use the saved next-payment anchor when available; otherwise explicitly assume the next full payment period. Monthly Budget acceleration is a separate monthly payment stream. Accrue simple daily interest on principal, post it monthly, round posted amounts to cents, apply payments to accrued/posted interest before principal, and cap the final payment. Bound simulation to fifty years. Unknown fees, offset balances, new borrowing and fixed-rate expiry remain explicit limitations.

Return the baseline plus lower/higher scenarios, payoff dates, future-interest totals and balance envelopes. Preserve actual history and the existing stacking design. The chart displays a subtle future scenario band and tooltips with the balance range. Accessible details expose rate cases and payoff/cost comparisons, data source and assumptions. Show how much interest/time the configured extra repayments save against the same baseline without the extra amount.

## Validation

Test exact schedule dates, daily accrual, leap/month-end boundaries, missing and stale anchors, zero interest, small/final payments, non-amortising loans, negative/invalid inputs, Budget extras counted once and bounded computation. Verify empirical quantiles, consecutive history, future-data exclusion, sparse personal history, series/currency/fixed-rate eligibility and stale/fallback metadata. Test chart escaping, envelope order, accessible scenario comparisons and authenticated route failure behaviour. Run an independent holdout diagnostic comparing constant-rate and previous linear-trend one-year predictions; report the result as historical evidence only. Verify the live liabilities page and save a screenshot. Commit only the feature files.
