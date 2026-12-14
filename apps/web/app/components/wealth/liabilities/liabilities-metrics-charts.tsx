"use client";

import { type JSX, lazy, Suspense } from "react";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";
import { ChartLoading } from "../../loading";
import { MetricsItem, MetricsItemTitle } from "../shared/metrics";

const LoanPaydownPlot = lazy(() =>
    import("./liabilities-metrics-plots").then(({ LoanPaydownPlot }) => ({
        default: LoanPaydownPlot,
    })),
);

const LoanBreakdownPlot = lazy(() =>
    import("./liabilities-metrics-plots").then(({ LoanBreakdownPlot }) => ({
        default: LoanBreakdownPlot,
    })),
);

const CHART_PLACEHOLDER = <ChartLoading className="size-full" />;

/**
 * Keeps repayment help and empty states available while loading the plot
 * only when loan history exists.
 *
 * @param props - The loans and the report date used for projections.
 */
export const AllLoansPaydownEstimationChart = ({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}): JSX.Element => {
    const hasHistory = loans.some((loan) => loan.history.length > 0);

    return (
        <MetricsItem className="col-span-1! flex flex-col gap-3 pb-2 lg:px-4 lg:py-4">
            <MetricsItemTitle
                label="Loan repayment progress"
                help="Outstanding balances from establishment to expected payoff. Missing history is estimated between known balances using the observed average rate. Dashed lines begin with the current calendar year and continue through projected payoff."
                className="lg:px-2"
            />

            <dd className="min-w-0 flex-1 lg:-mt-4 lg:mb-0">
                {hasHistory ? (
                    <div className="h-40 w-full" aria-hidden="true">
                        <Suspense fallback={CHART_PLACEHOLDER}>
                            <LoanPaydownPlot loans={loans} asOf={asOf} />
                        </Suspense>
                    </div>
                ) : (
                    <p className="py-8 text-sm text-kumo-subtle">
                        Add a loan balance to see repayment progress.
                    </p>
                )}

                {loans.some(
                    (loan) =>
                        loan.status === "not-repaying" ||
                        loan.status === "beyond-horizon",
                ) && (
                    <p className="mt-2 text-xs text-kumo-subtle">
                        Loans without a payoff date show the next 12 months.
                        Review their repayment assumptions below.
                    </p>
                )}
            </dd>
        </MetricsItem>
    );
};

/**
 * Reserves the balance comparison's space while loading its renderer.
 *
 * @param props - The loans whose balances are compared.
 */
export const AllLoansBreakdownHistoryChart = ({
    loans,
}: {
    loans: LoanPerformance[];
}): JSX.Element => (
    <MetricsItem className="col-span-1! flex flex-col gap-3 pb-2 lg:px-4 lg:py-4">
        <MetricsItemTitle
            label="Loan balances and lifetime cost"
            help="Each loan is one stack: principal paid down at the bottom, remaining balance above it, and estimated lifetime interest and recorded fees on top. Paid down and remaining together equal the original borrowing unless the balance has increased. The full height is estimated lifetime payments; missing estimates omit the striped segment."
        />

        <dd className="min-w-0 flex-1 lg:-mt-4 lg:mb-0">
            <div className="h-40 w-full" aria-hidden="true">
                <Suspense fallback={CHART_PLACEHOLDER}>
                    <LoanBreakdownPlot loans={loans} />
                </Suspense>
            </div>
        </dd>
    </MetricsItem>
);
