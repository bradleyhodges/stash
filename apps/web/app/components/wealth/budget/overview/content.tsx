"use client";

import {
    type CashFlow,
    currentFlowMonth,
} from "@repo/database/transactions/cash-flow";
import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/button";
import type { ComponentProps, JSX, ReactNode } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { RefreshNotice } from "../../shared/load-state";
import { Notice } from "../../shared/notice";
import { SectionTitle } from "../../shared/section";
import { TextLink } from "../../shared/text-link";
import { useBudgetPagePlan } from "../plan-provider";
import { BudgetBreakdown } from "./breakdown";
import { BudgetOverviewHero } from "./hero";
import { BudgetOverviewIncomePlan } from "./income-plan";
import { BudgetPayday } from "./payday";
import { BudgetSavingsGoals } from "./savings";
import { BudgetCategorySpending } from "./spending";

/** Shares one month-to-date cash-flow query across the overview's spending figures. */
export const BudgetOverview = ({
    breakdownHeading,
    categoryIcons,
    children,
}: {
    breakdownHeading: ReactNode;
    categoryIcons: ComponentProps<
        typeof BudgetCategorySpending
    >["categoryIcons"];
    children: ReactNode;
}): JSX.Element | null => {
    const { data: plan } = useBudgetPagePlan();
    const range = currentFlowMonth();
    const spending = useCashFlow({ ...range, account: "", search: "" });
    if (!plan) return null;

    // Match the currency before comparing the report with planned amounts
    const { currency, monthlyIncome, monthlyExpenses, monthlySavings } = plan;
    const report =
        spending.data?.currency === currency ? spending.data : undefined;
    const unallocated =
        plan.monthlyUnallocated ??
        monthlyIncome - monthlyExpenses - monthlySavings;
    const excludedCurrencies = [
        ...new Set([
            ...plan.excludedCurrencies,
            ...(report?.coverage.excludedCurrencies ?? []),
        ]),
    ];
    const coverage = [
        plan.monthlyUnallocated === null &&
            "The budget is incomplete. Review missing amounts and savings goal links.",
        excludedCurrencies.length > 0 &&
            `${excludedCurrencies.join(", ")} amounts are excluded from ${currency} totals.`,
        report?.coverage.unavailable &&
            "Some posted transactions have unavailable amounts.",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div className="@container space-y-6 py-3 2xl:space-y-10 2xl:pt-12 2xl:pb-32">
            <div className="grid items-start gap-y-6 2xl:gap-y-10 @min-[57rem]:grid-cols-[minmax(0,2.2fr)_1px_minmax(18rem,1fr)] @min-[57rem]:gap-x-6 2xl:@min-[57rem]:gap-x-10">
                <SpendingHero
                    report={report}
                    budgeted={monthlyExpenses}
                    pending={spending.isPending}
                    retry={() => void spending.refetch()}
                />

                <div
                    aria-hidden="true"
                    className="hidden self-stretch bg-kumo-line @min-[57rem]:row-span-2 @min-[57rem]:block"
                />

                <BudgetOverviewIncomePlan
                    income={monthlyIncome}
                    currency={currency}
                    plannedSpending={monthlyExpenses}
                    plannedSavings={monthlySavings}
                    unallocated={unallocated}
                />

                <div className="min-w-0 space-y-3">
                    <BudgetCategorySpending
                        plan={plan}
                        report={report}
                        range={range}
                        categoryIcons={categoryIcons}
                    />

                    {report && (
                        <RefreshNotice
                            error={spending.error}
                            isFetching={spending.isFetching}
                            retry={() => void spending.refetch()}
                        />
                    )}

                    {coverage && <Notice>{coverage}</Notice>}
                </div>

                <div className="min-w-0 space-y-5 2xl:space-y-6">
                    <BudgetSavingsGoals plan={plan} />

                    <BudgetPayday plan={plan} />
                </div>
            </div>

            <BudgetBreakdown plan={plan} heading={breakdownHeading} />

            {children}
        </div>
    );
};

/** Supplies the hero once spending is known and the plan has a positive budget. */
const SpendingHero = ({
    report,
    budgeted,
    pending,
    retry,
}: {
    report?: CashFlow;
    budgeted: number;
    pending: boolean;
    retry: () => void;
}): JSX.Element => {
    if (!report)
        return (
            <div
                className="flex h-62.5 flex-col items-start justify-center gap-3 rounded-xl border border-kumo-line bg-kumo-tint/40 p-6 text-sm"
                role={pending ? "status" : "alert"}
            >
                <p>
                    {pending
                        ? "Loading this month's spending…"
                        : "This month's spending couldn't be loaded."}
                </p>

                {!pending && (
                    <Button size="sm" onClick={retry}>
                        Retry spending
                    </Button>
                )}
            </div>
        );

    if (budgeted <= 0)
        return (
            <section className="flex h-62.5 flex-col justify-center gap-2 rounded-xl border border-kumo-line bg-kumo-tint/40 p-6">
                <SectionTitle>No spending budget yet</SectionTitle>

                <p className="text-sm text-kumo-subtle">
                    Add planned expenses to see how much is left to spend this
                    month.
                </p>

                <TextLink href="/budget#items">View budget items</TextLink>
            </section>
        );

    return (
        <BudgetOverviewHero
            amountLeft={budgeted - report.outflow}
            spent={report.outflow}
            budgeted={budgeted}
            currency={report.currency}
            remainingDays={dayjs(report.to)
                .endOf("month")
                .diff(dayjs(report.to), "day")}
            asOfDate={report.to}
        />
    );
};
