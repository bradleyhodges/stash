import {
    type LoanPayoffDetails,
    type PayoffProjection,
    projectLoanPayoff,
} from "@repo/database/budget/loan-payoff";

/** Avoid an amortization promise for loans whose future principal payments are unknown. */
export function payoffUnavailable(loan: LoanPayoffDetails): string | null {
    if (loan.kind === "credit")
        return "A payoff estimate is not available for revolving credit. You can still budget an extra payment.";
    if (loan.repaymentType && loan.repaymentType !== "PRINCIPAL_AND_INTEREST")
        return "This loan is not on principal-and-interest repayments. Future repayment terms are needed to estimate a payoff date.";
    if (
        loan.balance === null ||
        !Number.isFinite(loan.balance) ||
        loan.balance < 0 ||
        loan.balance > 1e9
    )
        return "A current loan balance is needed to estimate payoff. Check the linked liability and its latest sync.";
    if (
        loan.annualRate === null ||
        !Number.isFinite(loan.annualRate) ||
        loan.annualRate < 0 ||
        loan.annualRate > 1
    )
        return "Add an interest rate to the linked liability to see payoff estimates.";

    return null;
}

export function budgetPayoffComparison(
    loan: LoanPayoffDetails,
    savedExtra: number,
    proposedExtra: number,
    asOf: string,
) {
    const issue = payoffUnavailable(loan);
    const project = (payment: number | null): PayoffProjection | null =>
        !issue &&
        loan.balance !== null &&
        loan.annualRate !== null &&
        payment !== null &&
        payment >= 0.01 &&
        payment <= 2e9
            ? projectLoanPayoff({
                  balance: loan.balance,
                  annualRate: loan.annualRate,
                  monthlyPayment: payment,
                  asOf,
              })
            : null;
    const minimum = project(loan.minimumMonthlyPayment);
    const savedPayment = loan.scheduledMonthlyPayment + savedExtra;
    const proposedPayment = loan.scheduledMonthlyPayment + proposedExtra;
    const saved = project(savedPayment);
    const proposed = project(proposedPayment);
    const base = project(loan.scheduledMonthlyPayment);
    // Include the unaccelerated schedule so removing an existing top-up does not change the axes.
    const horizon = Math.min(
        600,
        Math.max(minimum?.months ?? 0, base?.months ?? 0, saved?.months ?? 0) ||
            360,
    );
    const balanceAt = (projection: PayoffProjection | null, month: number) =>
        projection?.points[month]?.balance ??
        (projection?.status === "paid-off" ? 0 : null);
    const chart = Array.from({ length: horizon + 1 }, (_, month) => ({
        month,
        minimum: balanceAt(minimum, month),
        saved: balanceAt(saved, month),
        proposed: balanceAt(proposed, month),
    }));
    const ceiling = Math.max(
        loan.balance ?? 0,
        ...chart.flatMap((row) => [row.minimum ?? 0, row.saved ?? 0]),
        ...Array.from(
            { length: horizon + 1 },
            (_, month) => balanceAt(base, month) ?? 0,
        ),
    );
    const suggestionBase = Math.max(
        savedPayment,
        loan.minimumMonthlyPayment ?? 0,
    );
    const suggestions = [5, 10, 20].map((percent) => {
        const payment =
            Math.round(suggestionBase * (1 + percent / 100) * 100) / 100;
        const extra = Math.max(
            0,
            Math.round((payment - loan.scheduledMonthlyPayment) * 100) / 100,
        );

        return { percent, payment, extra, projection: project(payment) };
    });

    return {
        issue,
        minimum,
        saved,
        proposed,
        savedPayment,
        proposedPayment,
        chart,
        ceiling,
        horizon,
        suggestions,
        suggestionBase,
    };
}

export function payoffDuration(months: number) {
    const years = Math.floor(months / 12),
        rest = months % 12;

    return (
        [years ? `${years}y` : null, rest ? `${rest}m` : null]
            .filter(Boolean)
            .join(" ") || "Paid off"
    );
}
