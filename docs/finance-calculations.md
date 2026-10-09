# Financial planning calculations

These calculators are scenarios, not tax-return preparation or financial advice. Amounts are AUD unless a FIFO trade explicitly carries another currency. Personal workbook values are not defaults or source data. A missing or invalid input produces an error, never a substituted balance.

## Australian salary estimate

Version `AU-resident-salary-2026-10-09.1`, reviewed 9 October 2026. Supported income years: **2025–26 and 2026–27**. The displayed monthly take-home figure is annual estimated liability divided by 12; it is not a PAYG payslip calculation.

The caller must confirm: adult age 18–64, single, Australian resident for the full year, salary and ordinary cash bonus only, no dependants, deductions, other offsets, Medicare exemption, fringe benefits, investment or foreign income, or special super arrangements. Appropriate private hospital cover throughout the year is required because Medicare levy surcharge is not implemented. Cases outside these assumptions return `status: "unsupported"` with reasons and no take-home result.

### Versioned rules and official evidence

| Rule | 2025–26 | 2026–27 | Source |
| --- | --- | --- | --- |
| Resident tax threshold | $18,200 | $18,200 | [ATO resident rates](https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents); [Income Tax Rates Act, Schedule 7](https://www.legislation.gov.au/C2004A03348/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html) |
| Marginal ordinary income rates | 16% to $45,000; 30% to $135,000; 37% to $190,000; 45% above | 15% to $45,000; remaining bands unchanged | Same resident-rate sources |
| LITO | Up to $700 at $37,500; reduce by 5% of excess to $45,000, then $325 less 1.5% of excess, minimum zero | Same | [ATO legal database, section 61-115](https://www.ato.gov.au/law/view/document?docid=PAC%2F19970038%2F61-115); [Income Tax Assessment Act, section 61-115](https://www.legislation.gov.au/C2004A05138/2020-06-22/2020-06-22/text/1/epub/OEBPS/document_2/document_2.html) |
| Single Medicare levy | Nil through $28,011; capped at 10% of excess through $35,013; otherwise 2% | Current enacted rule is the same | [Medicare Levy Act, sections 3, 6 and 7](https://www.legislation.gov.au/C2004A03351/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html); [2026 amending Act, Schedule 5 item 14](https://www.legislation.gov.au/C2026A00058/asmade/2026-06-30/text/original/pdf) explicitly applies the uplift to 2025–26 and later assessments |
| HELP marginal bands | 15% of repayment income above $67,000 up to $125,000; 17% above $125,000 | Minimum $69,528; second band $129,717 | [ATO repayment rates](https://www.ato.gov.au/tax-rates-and-codes/study-and-training-support-loans-rates-and-repayment-thresholds); [2025 amending Act, Schedule 2 section 154-20](https://www.legislation.gov.au/C2025A00030/asmade/2025-08-02/text/original/epub/OEBPS/document_1/document_1.html); [2026–27 official threshold notice](https://www.legislation.gov.au/C2026G00249/asmade/2026-04-20/text/original/epub/OEBPS/document_1/document_1.html) |
| Employer SG percentage | 12% | 12% | [ATO super guarantee](https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee) |
| Standard concessional cap | $30,000 | $32,500 | [ATO contribution caps](https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/contributions-caps); [ATO hosted publication, pages 2–3](https://caat-p-001.sitecorecontenthub.cloud/api/public/content/0-af5a46ad-7287-431c-be8e-4a0c9bbc5fc1) |

The Medicare amounts above are **enacted amounts**, not forecast indexation. The current-year estimate may need revision if later legislation changes assessment thresholds. No proposed deduction or tax change is automatically assumed.

Cash salary is the entered salary divided by 1.12 when its package includes employer super, rounded to cents. Bonus is entered as cash outside this package. The bonus's ordinary-earnings toggle controls its employer-super treatment. Salary sacrifice reduces taxable salary but does not reduce the employer's SG earnings base ([ATO salary sacrifice guidance](https://www.ato.gov.au/law/view/pdf/gdn/gdn2020-001.pdf)). Super is shown before any fund tax.

Taxable and HELP repayment incomes are floored to whole dollars. LITO reduces income tax only and cannot refund unused offset or reduce Medicare. Salary-sacrificed super is added back when determining HELP repayment income. Compulsory HELP repayment is the minimum of the marginal result, 10% of repayment income, and entered repayable debt. The caller must enter debt after relevant indexation and repayments; indexation and voluntary repayments are not simulated.

Cash earnings are bounded to $200,000. Employer SG plus sacrifice must remain within the standard concessional cap. Salary is assumed evenly paid. For 2025–26 a bonus that could exceed the $62,500 SG earnings base in one quarter is rejected. This avoids silently applying an annual substitute for a quarterly cap. Carry-forward contributions, Division 293, special employer arrangements, multiple employers, pensions, tax-return deductions and Medicare surcharge are outside scope.

## Loan payoff

`projectLoanPayoff` is a monthly fixed-rate model. Monthly interest is opening balance × annual nominal percentage ÷ 1200, rounded to cents. Monthly fees are rounded to cents and charged before each end-of-month payment. Payments include interest and fees; the final payment is limited to the outstanding amount. Zero principal incurs no further payments or fees.

The result distinguishes `paid-off`, `non-amortising` and `horizon`. A first payment no greater than interest and fees stops the calculation and reports non-amortisation, including any first-period balance increase. The default horizon is 600 months; the maximum is 1200. For a horizon/non-amortising result, totals describe the calculated period only. Daily-interest conventions, offsets, redraw, variable rates and exit fees are not modelled. The interface compares base and extra-payment scenarios only when both reach payoff.

## FIRE projection

`projectFire` keeps accessible portfolio and super separate. Accessible FIRE target = annual expenses ÷ withdrawal-rate fraction. Real annual return = (1 + nominal-return fraction) ÷ (1 + inflation fraction) − 1. Contributions occur at year-end and stay constant in today's purchasing power. Negative annual saving reduces the portfolio, floored at zero with a depletion warning. The default and maximum horizon are 100 years; unreached FIRE is `yearsToFire: null`.

The interface treats after-tax income less spending as accessible saving. The user explicitly chooses manual accessible assets or the tracked AUD investable total. The tracked total is assets before debt; it cannot be selected when the server reports incomplete values. Foreign currencies are excluded. User-entered accessible assets should account for debt and assets unavailable for spending. Primary residence, vehicles and super are excluded from accessible FIRE.

Super inputs represent a separate current balance and annual contribution after fund tax. No preservation age or release condition is inferred. Super never changes `yearsToFire`. This is a constant-return accumulation scenario, not a retirement drawdown model, sequence-of-returns simulation or guarantee of withdrawal sustainability. Nominal return should already account for investment taxes and fees.

Saving persists the existing planning settings only (income, spending, ages, returns, inflation, withdrawal rate and whether to display super). Manual portfolio/super amounts stay local and are not invented from incomplete account records.

## FIFO investment lots

`calculateFifo(trades, { historyComplete: true })` requires a complete history from acquisition, not one page of trades. It supports buys/sells with fractional units and explicit brokerage; up to 10,000 trades per calculation. It validates IDs, calendar dates, positive units, finite values, consistent holding currency and sufficient acquired units before each sale. It sorts dates ascending, preserving caller order for equal dates. Callers must provide actual execution order when dates alone are ambiguous.

Buy brokerage is allocated into unit cost. Sale brokerage reduces proceeds, allocated proportionally across matched FIFO lots. Results expose disposal totals, each acquisition match, remaining units/cost, and summaries per currency. Currencies are never silently combined. Intermediate values retain precision; UI amounts round for display only. A machine-precision tolerance accepts floating-point artefacts such as 0.1 + 0.2, while rejecting material oversells.

The long-held flag uses a calendar anniversary and excludes both acquisition and disposal days: sale on the anniversary does not qualify; sale on the following day does. Leap-day anniversaries clamp to February's last day. See [ATO discount-method guidance](https://www.ato.gov.au/forms-and-instructions/capital-gains-tax-guide-2022/part-a-about-capital-gains-tax/how-to-work-out-your-capital-gain-or-capital-loss) and [ATO CGT education](https://smallbusiness.taxsuperandyou.gov.au/capital-gains-tax/the-discount-method).

The flag establishes holding period only. No discount is applied and no taxable net gain is claimed: loss offsets must precede discounts and depend on the relevant tax year, other gains and carried-forward losses. Pre-22 September 1999 acquisitions, corporate actions, transfers, distributions, managed-fund cost-base adjustments, FX conversions and special CGT concessions are outside this scenario. FIFO is a user-selected scenario assumption, not the only permissible tax-lot choice. The manual UI supports one AUD investment and up to 100 trades and never consumes paginated account history.

## Validation

Run `pnpm --filter web exec vitest run --config lib/finance/vitest.config.ts` for date/frequency arithmetic, monthly loan bounds and fees, FIRE growth/depletion/super separation, FIFO fractional fees/history/currency/oversell rules, and versioned tax/Medicare/LITO/HELP bracket and salary-scope boundaries.
