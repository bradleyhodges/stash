import type { JSX } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";

export const LiabilityPerformanceDetails = ({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}): JSX.Element => {
    // const projected = loans.filter((loan) => loan.payoffDate);
    // const complete = loans.every(
    //     (loan) => loan.status === "paid-off" || loan.status === "projected",
    // );
    // const payoff = complete
    //     ? projected
    //           .map((loan) => loan.payoffDate ?? "")
    //           .sort()
    //           .at(-1)
    //     : null;
    // const hasScenarios = loans.some((loan) => loan.scenarios);
    // const hasPortfolioRange = complete && hasScenarios;
    // const lowerPayoff = hasScenarios ? scenarioPayoff(loans, "lower") : null;
    // const higherPayoff = hasScenarios ? scenarioPayoff(loans, "higher") : null;

    return (
        <div className="space-y-2 text-sm">
            {/* <p className="text-kumo-subtle">
                {payoff ? (
                    <>
                        At current rates and saved repayments, these loans could
                        be cleared by{" "}
                        <strong className="font-medium text-foreground">
                            {dateLabel(payoff)}
                        </strong>
                        .
                    </>
                ) : complete ? (
                    "These loans have no outstanding balance."
                ) : (
                    "Some loans need more details or larger repayments before a payoff date can be estimated."
                )}

                {hasPortfolioRange &&
                    (lowerPayoff && higherPayoff
                        ? lowerPayoff === higherPayoff
                            ? ` Historical rate scenarios give the same final payoff date: ${dateLabel(lowerPayoff)}.`
                            : ` Historical rate scenarios give a final payoff between ${dateLabel(lowerPayoff)} and ${dateLabel(higherPayoff)}.`
                        : " At least one historical rate scenario does not clear all loans within 50 years.")}
                {hasScenarios && " Shading shows historical rate scenarios."}

                {loans.some(
                    (loan) =>
                        loan.scenarios &&
                        (!loan.payoffDate || !loan.scenarios.higher.payoffDate),
                ) &&
                    " Shading is limited to the next 12 months where a scenario has no payoff date."}
                {loans.some((loan) => loan.historyEstimated) &&
                    " Earlier balances include estimates."}
            </p> */}

            <details className="group w-full">
                <summary className="ml-auto w-fit cursor-pointer rounded-sm text-xs text-kumo-subtle/60 underline decoration-[#f5f5f5] underline-offset-4 transition-colors hover:text-kumo-subtle focus-visible:outline-2 focus-visible:outline-offset-4">
                    Loan estimates and assumptions
                </summary>

                <div className="mt-3 space-y-4 rounded-lg border border-kumo-line p-4">
                    <p className="text-xs leading-5 text-kumo-subtle">
                        Calculated {dateLabel(asOf)}. The baseline holds each
                        current rate constant and uses dated repayments at the
                        saved frequency, with Budget extras paid separately each
                        month. Daily interest uses actual/365 and is posted
                        monthly on calculation-date anniversaries; the lender's
                        posting day and any interest already accrued but not yet
                        posted are unknown. Historical rate scenarios are
                        available only for eligible variable-rate AUD mortgages.
                        Future fees, offsets, redraws, refinancing and
                        fixed-rate expiry are not modelled. Repayments and
                        Budget extras are assumed to continue unchanged. Figures
                        are conditional estimates, not a lender quote.
                    </p>

                    {loans.map((loan) => (
                        <section
                            key={loan.id}
                            aria-label={`${loan.name} estimate`}
                            className="space-y-2 border-t border-kumo-line pt-3"
                        >
                            <h3 className="font-medium">{loan.name}</h3>

                            <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs sm:grid-cols-3">
                                <div>
                                    <dt className="text-kumo-subtle">
                                        Original / remaining
                                    </dt>

                                    <dd>
                                        {money(
                                            loan.originalBalance,
                                            loan.currency,
                                        )}{" "}
                                        /{" "}
                                        {money(
                                            loan.currentBalance,
                                            loan.currency,
                                        )}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Monthly repayment equivalent
                                    </dt>

                                    <dd>
                                        {money(
                                            loan.monthlyPayment,
                                            loan.currency,
                                        )}

                                        {loan.extraMonthlyPayment > 0 &&
                                            ` (includes ${money(loan.extraMonthlyPayment, loan.currency)} extra)`}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Payoff at current rate
                                    </dt>

                                    <dd>
                                        {payoffLabel(
                                            loan.status,
                                            loan.payoffDate,
                                        )}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Estimated lifetime payments
                                    </dt>

                                    <dd>
                                        {money(
                                            loan.estimatedLifetimePayments,
                                            loan.currency,
                                        )}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Loan start / contractual end
                                    </dt>

                                    <dd>
                                        {dateLabel(loan.startDate)} /{" "}
                                        {dateLabel(loan.endDate)}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Current interest rate
                                    </dt>

                                    <dd>
                                        {loan.annualRate === null
                                            ? "Not available"
                                            : `${loan.annualRate.toFixed(2)}% p.a.; held constant`}
                                    </dd>
                                </div>

                                <div>
                                    <dt className="text-kumo-subtle">
                                        Future interest at current rate
                                    </dt>

                                    <dd>
                                        {money(
                                            loan.futureInterest,
                                            loan.currency,
                                        )}
                                    </dd>
                                </div>
                            </dl>

                            <AccelerationSavings loan={loan} />

                            <RateScenarios loan={loan} />

                            {loan.historyEstimated && (
                                <p className="text-xs text-kumo-subtle">
                                    Missing history is reconstructed between
                                    recorded balances. Past interest uses the
                                    greater of monthly estimated accrual and
                                    recorded interest, because payment entries
                                    may be incomplete. Lender posting rules,
                                    offsets and fees can change the result.
                                    Lifetime payments are an estimate, not a
                                    lender statement.
                                </p>
                            )}

                            {loan.issues.length > 0 && (
                                <ul className="list-disc space-y-1 ps-4 text-xs text-kumo-subtle">
                                    {loan.issues.map((issue) => (
                                        <li key={issue}>{issue}</li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    ))}
                </div>
            </details>
        </div>
    );
};

/**
 * Labels the current payoff status and date, with explicit results for unavailable
 * projections.
 *
 * @param status - The repayment projection status.
 * @param date - The projected payoff date, if known.
 *
 * @returns The label to show for the scenario.
 */
const payoffLabel = (
    status: LoanPerformance["status"],
    date: string | null,
): string => {
    if (status === "paid-off") return "Paid off";
    if (date) return dateLabel(date);
    if (status === "not-repaying") return "Not repaying";
    if (status === "beyond-horizon") return "Beyond 50 years";

    return "Not available";
};

/**
 * Finds when the last outstanding loan is projected to finish in the selected rate scenario.
 *
 * @param loans - The loans represented by the portfolio.
 * @param scenario - The historical rate scenario to read.
 *
 * @returns The latest payoff date, or null when the group cannot be projected.
 */
const _scenarioPayoff = (
    loans: LoanPerformance[],
    scenario: "lower" | "higher",
): string | null => {
    const dates = loans
        .filter((loan) => loan.status !== "paid-off")
        .map((loan) =>
            loan.scenarios
                ? loan.scenarios[scenario].payoffDate
                : loan.payoffDate,
        );

    return dates.every((date) => date !== null)
        ? (dates
              .filter((date) => date !== null)
              .sort()
              .at(-1) ?? null)
        : null;
};

/**
 * Formats short savings in days and approximates longer durations in months or years.
 *
 * @param days - The number of days removed from the repayment schedule.
 *
 * @returns A duration label for the comparison.
 */
const timeSaved = (days: number): string => {
    if (days < 30) return `${days} ${days === 1 ? "day" : "days"}`;
    const years = days >= 365;
    const amount = Math.round((days / (years ? 365.25 : 30.4375)) * 10) / 10;

    return `about ${amount} ${years ? "year" : "month"}${amount === 1 ? "" : "s"}`;
};

/**
 * Shows projected interest and time savings where the accelerated comparison has usable
 * results.
 *
 * @param props - The loan and its acceleration estimates.
 */
const AccelerationSavings = ({ loan }: { loan: LoanPerformance }) => {
    const savings = loan.acceleration;
    if (!savings) return null;
    const parts = [
        savings.interestSaved !== null
            ? `${money(savings.interestSaved, loan.currency)} in future interest`
            : null,
        savings.daysSaved !== null ? timeSaved(savings.daysSaved) : null,
    ].filter((part) => part !== null);

    return (
        <p className="text-xs leading-5">
            Your {money(loan.extraMonthlyPayment, loan.currency)} monthly Budget
            extra
            {parts.length > 0 ? (
                <>
                    {" "}
                    saves an estimated {parts.join(" and ")} compared with the
                    same current-rate plan without the extra.
                </>
            ) : (
                <>
                    {" "}
                    is included in the current-rate payoff estimate. Without the
                    extra, no payoff is projected within 50 years.
                </>
            )}
        </p>
    );
};

/**
 * Compares lower and higher future rates against the current rate and shows their historical
 * basis.
 *
 * @param props - The loan with its scenario projections and evidence.
 */
const RateScenarios = ({ loan }: { loan: LoanPerformance }) => {
    const scenarios = loan.scenarios;
    const evidence = loan.rateEvidence;
    if (!scenarios || !evidence) return null;
    const cases = [
        { label: "Lower rate", ...scenarios.lower },
        {
            label: "Current rate",
            annualRateAfterYear: loan.annualRate,
            payoffDate: loan.payoffDate,
            futureInterest: loan.futureInterest,
            status: loan.status,
        },
        { label: "Higher rate", ...scenarios.higher },
    ];

    return (
        <div className="space-y-2 pt-1">
            <table className="w-full table-fixed text-left text-xs">
                <caption className="sr-only">
                    {loan.name}: rate and payoff scenarios
                </caption>

                <thead className="text-kumo-subtle">
                    <tr>
                        <th
                            scope="col"
                            className="w-[23%] py-2 pe-2 font-normal"
                        >
                            Rate case
                        </th>

                        <th
                            scope="col"
                            className="w-[23%] py-2 pe-2 font-normal"
                        >
                            Rate after one year
                        </th>

                        <th
                            scope="col"
                            className="w-[29%] py-2 pe-2 font-normal"
                        >
                            Estimated payoff
                        </th>

                        <th scope="col" className="py-2 font-normal">
                            Future interest
                        </th>
                    </tr>
                </thead>

                <tbody>
                    {cases.map((scenario) => (
                        <tr
                            key={scenario.label}
                            className="border-t border-kumo-line align-top"
                        >
                            <th scope="row" className="py-2 pe-2 font-medium">
                                {scenario.label}
                            </th>

                            <td className="py-2 pe-2 tabular-nums">
                                {scenario.annualRateAfterYear === null
                                    ? "Not available"
                                    : `${scenario.annualRateAfterYear.toFixed(2)}%`}
                            </td>

                            <td className="py-2 pe-2">
                                {payoffLabel(
                                    scenario.status,
                                    scenario.payoffDate,
                                )}
                            </td>

                            <td className="py-2 wrap-break-word tabular-nums">
                                {money(scenario.futureInterest, loan.currency)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <p className="text-xs leading-5 text-kumo-subtle">
                Lower and higher cases use the historical 10th and 90th
                percentiles of rolling 12-month rate changes, bracketing the
                current rate. Each change ramps over the first 365 days, then
                the rate is held constant. These are sensitivity cases, not a
                probability forecast or confidence interval.
            </p>

            <p className="text-xs leading-5 text-kumo-subtle">
                Source:{" "}
                <a
                    href={evidence.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                    {evidence.label}
                </a>{" "}
                ({evidence.seriesId}). Published{" "}
                {dateLabel(evidence.publishedAt)}. Uses rates from{" "}
                {dateLabel(evidence.fromDate)} to {dateLabel(evidence.toDate)}:{" "}
                {evidence.sampleCount} rolling 12-month changes.
                {evidence.personalSampleCount > 0 &&
                    ` Also includes ${evidence.personalSampleCount} changes from this loan's recorded rate history, widening the cases where needed.`}
                {evidence.source === "bundled"
                    ? " Bundled source copy used because a live refresh was unavailable."
                    : " Uses the daily-cached RBA source."}
                {evidence.stale &&
                    " The latest observation is more than three months old; recent rate changes may not be reflected."}
            </p>
        </div>
    );
};
