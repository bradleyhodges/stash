"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Progress } from "@repo/design-system/components/progress";
import { useMemo, useState } from "react";
import { money, percent } from "@/lib/wealth/format";
import { useLiabilityPerformance } from "@/lib/wealth/use-liability-performance";
import { SelectField } from "../forms/select-field";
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

export function LiabilityMetrics() {
    const query = useLiabilityPerformance();
    const [selectedCurrency, setCurrency] = useState("AUD");
    const [selectedLoan, setLoan] = useState("");
    const data = query.data;
    const currency = data?.currencies.includes(selectedCurrency)
        ? selectedCurrency
        : (data?.currencies[0] ?? "AUD");
    const currencyLoans = useMemo(
        () => data?.loans.filter((loan) => loan.currency === currency) ?? [],
        [data, currency],
    );
    const selection = currencyLoans.some((loan) => loan.id === selectedLoan)
        ? selectedLoan
        : "";
    const loans = useMemo(
        () =>
            selection
                ? currencyLoans.filter((loan) => loan.id === selection)
                : currencyLoans,
        [currencyLoans, selection],
    );
    if (!data)
        return (
            <div
                className="rounded-lg border border-kumo-line p-5"
                role={query.error ? "alert" : "status"}
            >
                <p className="text-kumo-subtle text-sm">
                    {query.error?.message ??
                        "Loading loan history and forecasts…"}
                </p>
                {query.error && (
                    <Button
                        className="mt-3"
                        variant="secondary"
                        onClick={() => void query.refetch()}
                    >
                        Retry loan forecasts
                    </Button>
                )}
            </div>
        );
    if (!data.loans.length)
        return (
            <div className="rounded-lg border border-kumo-line p-5 text-kumo-subtle text-sm">
                Add your first liability to see balances, repayment history and
                a payoff estimate.
            </div>
        );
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
        <section aria-label="Loan performance" className="space-y-3">
            {/* <div className="flex flex-wrap items-end justify-between gap-3">
                <p className="text-kumo-subtle text-xs">
                    {loans.length} {loans.length === 1 ? "loan" : "loans"} ·{" "}
                    {currency} · Estimated monthly repayments
                </p>

                <div className="flex max-w-full flex-wrap gap-3">
                    {data.currencies.length > 1 && (
                        <SelectField
                            label="Chart currency"
                            value={currency}
                            onValueChange={(value) => {
                                setCurrency(value);
                                setLoan("");
                            }}
                            items={data.currencies.map((code) => ({
                                label: code,
                                value: code,
                            }))}
                        />
                    )}
                    {currencyLoans.length > 1 && (
                        <SelectField
                            label="Loans shown"
                            value={selection}
                            onValueChange={setLoan}
                            items={[
                                { label: "All loans", value: null },
                                ...currencyLoans.map((loan) => ({
                                    label: loan.name,
                                    value: loan.id,
                                })),
                            ]}
                        />
                    )}
                </div>
            </div> */}

            {query.error && (
                <p role="alert" className="text-sm">
                    The latest refresh failed. Showing the last loaded
                    estimates.{" "}
                    <button
                        type="button"
                        className="underline"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </button>
                </p>
            )}

            <Metrics className="grid grid-cols-1 items-stretch lg:grid lg:grid-cols-3">
                <div className="flex min-w-0 flex-col">
                    <div className="flex flex-col border-kumo-line border-b xl:flex-row">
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
                                <span className="text-kumo-subtle text-sm">
                                    Add the missing balances to see progress.
                                </span>
                            ) : (
                                <>
                                    <Progress
                                        value={progress}
                                        aria-label="Original principal cleared"
                                        className="h-3 w-full"
                                    />
                                    <span className="shrink-0 font-semibold text-sm tabular-nums">
                                        {percent(progress, 1)}
                                    </span>
                                </>
                            )}
                        </dd>
                    </MetricsItem>
                </div>

                <AllLoansPaydownEstimationChart
                    loans={loans}
                    asOf={data.asOf}
                />
                <AllLoansBreakdownHistoryChart loans={loans} />
            </Metrics>
            
            <LiabilityPerformanceDetails loans={loans} asOf={data.asOf} />
        </section>
    );
}
