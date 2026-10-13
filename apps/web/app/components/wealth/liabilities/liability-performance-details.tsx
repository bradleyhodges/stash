import { dateLabel, money } from "@/lib/wealth/format";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";

export function LiabilityPerformanceDetails({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}) {
    const projected = loans.filter((loan) => loan.payoffDate);
    const complete = loans.every(
        (loan) => loan.status === "paid-off" || loan.status === "projected",
    );
    const payoff = complete
        ? projected
              .map((loan) => loan.payoffDate ?? "")
              .sort()
              .at(-1)
        : null;
    return (
        <div className="space-y-2 text-sm">
            <p className="text-kumo-subtle">
                {payoff ? (
                    <>
                        At the saved repayment rate, these loans could be
                        cleared by{" "}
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
                {loans.some((loan) => loan.historyEstimated) &&
                    " Earlier balances include estimates."}
            </p>
            <details className="group">
                <summary className="w-fit cursor-pointer rounded-sm text-kumo-subtle underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">
                    Loan estimates and assumptions
                </summary>
                <div className="mt-3 space-y-4 rounded-lg border border-kumo-line p-4">
                    <p className="text-kumo-subtle text-xs leading-5">
                        Calculated {dateLabel(asOf)}. Monthly estimates use the
                        saved repayment and any Budget acceleration. Variable
                        rates change annually by the observed average
                        percentage-point change, capped at ±2 points a year and
                        between 0% and 100%. This is a scenario, not a
                        confidence interval. Fees, offsets, redraws and future
                        changes to your budget are excluded unless already
                        recorded.
                    </p>
                    {loans.map((loan) => (
                        <section
                            key={loan.id}
                            aria-label={`${loan.name} estimate`}
                            className="space-y-2 border-kumo-line border-t pt-3"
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
                                        Monthly repayment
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
                                        Estimated payoff
                                    </dt>
                                    <dd>
                                        {loan.status === "paid-off"
                                            ? "Paid off"
                                            : loan.payoffDate
                                              ? dateLabel(loan.payoffDate)
                                              : "Not available"}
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
                                        Interest assumption
                                    </dt>
                                    <dd>
                                        {loan.annualRate === null
                                            ? "Not available"
                                            : `${loan.annualRate.toFixed(2)}% p.a.${loan.annualRateChange !== 0 ? `; ${loan.annualRateChange > 0 ? "+" : ""}${loan.annualRateChange.toFixed(2)} points/year from ${loan.rateTrendYears.toFixed(1)} years of history` : "; held constant"}`}
                                    </dd>
                                </div>
                            </dl>
                            {loan.historyEstimated && (
                                <p className="text-kumo-subtle text-xs">
                                    Missing history is reconstructed between
                                    recorded balances. Past interest uses the
                                    greater of monthly estimated accrual and
                                    recorded interest, because payment entries
                                    may be incomplete. Offsets and daily
                                    compounding can change the result. Lifetime
                                    payments are an estimate, not a lender
                                    statement.
                                </p>
                            )}
                            {loan.issues.length > 0 && (
                                <ul className="list-disc space-y-1 ps-4 text-kumo-subtle text-xs">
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
}
