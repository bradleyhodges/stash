"use client";

import { Button } from "@repo/design-system/components/button";
import { Progress } from "@repo/design-system/components/progress";
import { useMemo, useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { money, percent } from "@/lib/wealth/format";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";
import { useLiabilityPerformance } from "@/lib/wealth/use-liability-performance";
import { Loading } from "../../loading";
import { SelectField } from "../forms/select-field";
import { RefreshNotice } from "../shared/load-state";
import {
    Metrics,
    MetricsItem,
    MetricsItemTitle,
    MetricsItemValue,
} from "../shared/metrics";
import {
    AllLoansBreakdownHistoryChart,
    AllLoansPaydownEstimationChart,
} from "./liabilities-metrics-charts";
import { LiabilityPerformanceDetails } from "./liability-performance-details";

/** Manage the selected currency and retain the most recent figures during a refresh. */
export const LiabilityMetrics = (): React.JSX.Element => {
    const query = useLiabilityPerformance();
    const { currency: defaultCurrency } = useInstanceIdentity();
    const [selectedCurrency, setCurrency] = useState<string | null>(null);
    const preferredCurrency = selectedCurrency ?? defaultCurrency;
    const data = query.data;
    const currency = data?.currencies.includes(preferredCurrency)
        ? preferredCurrency
        : (data?.currencies[0] ?? defaultCurrency);
    const loans = useMemo(
        () => data?.loans.filter((loan) => loan.currency === currency) ?? [],
        [data, currency],
    );

    if (!data && query.error)
        return (
            <div
                className="rounded-lg border border-kumo-line p-5"
                role="alert"
            >
                <p className="text-sm text-kumo-subtle">
                    {query.error.message}
                </p>

                <Button
                    className="mt-3"
                    variant="secondary"
                    onClick={() => void query.refetch()}
                >
                    Retry loan forecasts
                </Button>
            </div>
        );

    if (!data)
        return (
            <Loading label="Loading loan history and forecasts…">
                <Metrics className="grid grid-cols-1 items-stretch lg:grid lg:grid-cols-3">
                    <LoanBalanceMetrics loans={[]} currency={currency} />

                    {["Payoff estimate", "Balance history"].map((label) => (
                        <MetricsItem
                            key={label}
                            className="col-span-1! space-y-3"
                        >
                            <MetricsItemTitle label={label} />

                            <dd skullet-block="" className="h-40 rounded-lg" />
                        </MetricsItem>
                    ))}
                </Metrics>
            </Loading>
        );

    if (!data.loans.length)
        return (
            <>
                <RefreshNotice
                    error={query.error}
                    isFetching={query.isFetching}
                    retry={() => void query.refetch()}
                />

                <div className="rounded-lg border border-kumo-line p-5 text-sm text-kumo-subtle">
                    Add your first liability to see balances, repayment history
                    and a payoff estimate.
                </div>
            </>
        );

    return (
        <section aria-label="Loan performance" className="space-y-3">
            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />

            {data.currencies.length > 1 && (
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <p className="text-xs text-kumo-subtle">
                        {loans.length} {loans.length === 1 ? "loan" : "loans"}
                        {" · "}
                        {currency} · Currencies are shown separately
                    </p>

                    <SelectField
                        label="Chart currency"
                        value={currency}
                        onValueChange={setCurrency}
                        items={data.currencies.map((code) => ({
                            label: code,
                            value: code,
                        }))}
                    />
                </div>
            )}

            <Metrics className="grid grid-cols-1 items-stretch lg:grid lg:grid-cols-3">
                <LoanBalanceMetrics loans={loans} currency={currency} />

                <AllLoansPaydownEstimationChart
                    loans={loans}
                    asOf={data.asOf}
                />

                <AllLoansBreakdownHistoryChart loans={loans} />
            </Metrics>

            <LiabilityPerformanceDetails loans={loans} asOf={data.asOf} />
        </section>
    );
};

/** Show the combined principal and progress for loans in a single currency. */
const LoanBalanceMetrics = ({
    loans,
    currency,
}: {
    loans: LoanPerformance[];
    currency: string;
}): React.JSX.Element => {
    // A missing balance makes totals and repayment progress unknown for the whole selection.
    const complete = loans.every((loan) => loan.currentBalance !== null);
    const original = loans.reduce((sum, loan) => sum + loan.originalBalance, 0);
    const remaining = complete
        ? loans.reduce((sum, loan) => sum + (loan.currentBalance ?? 0), 0)
        : null;
    const principal =
        remaining === null ? null : Math.max(0, original - remaining);
    const progress =
        principal === null || original <= 0
            ? null
            : Math.min(100, (principal / original) * 100);

    return (
        <div className="flex min-w-0 flex-col">
            <div className="flex flex-col border-b border-kumo-line xl:flex-row">
                <MetricsItem className="gap-3 border-b lg:px-6 lg:py-4 lg:pb-6 xl:w-1/2 xl:border-r xl:border-b-0">
                    <MetricsItemTitle
                        label="Balance remaining"
                        help="Outstanding principal across the selected loans, using linked bank balances where available. Future interest is shown in estimated lifetime cost."
                    />

                    <MetricsItemValue
                        value={money(remaining, currency, true)}
                    />
                </MetricsItem>

                <MetricsItem className="gap-3 border-l-0! lg:px-6 lg:py-4 lg:pb-6 xl:w-1/2">
                    <MetricsItemTitle
                        label="Net balance paid down"
                        help="Original borrowing less the combined current balances. Increases on one loan reduce overall progress. This is not the total of your cash repayments."
                    />

                    <MetricsItemValue
                        value={money(principal, currency, true)}
                    />
                </MetricsItem>
            </div>

            <MetricsItem className="flex flex-col justify-center gap-3 border-0! lg:px-6 lg:py-4">
                <MetricsItemTitle label="Original principal cleared" />

                <dd className="flex items-center gap-2">
                    {progress === null ? (
                        <span className="text-sm text-kumo-subtle">
                            Add the missing balances to see progress.
                        </span>
                    ) : (
                        <>
                            <Progress
                                value={progress}
                                aria-label="Original principal cleared"
                                className="h-3 w-full"
                            />

                            <span className="shrink-0 text-sm font-semibold tabular-nums">
                                {percent(progress, 1)}
                            </span>
                        </>
                    )}
                </dd>
            </MetricsItem>
        </div>
    );
};
