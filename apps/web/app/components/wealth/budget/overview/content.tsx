"use client";

import dayjs from "@repo/dayjs";
import { Separator } from "@repo/design-system/components/separator";
import type { JSX, ReactNode } from "react";
import { overviewActivity } from "@/app/components/wealth/overview/overview-content";
import { useOverview } from "@/app/components/wealth/overview/overview-provider";
import { useOverviewFlows } from "@/app/components/wealth/overview/use-overview-flows";
import { LoadState } from "@/app/components/wealth/shared/load-state";
import { balanceSheet } from "@/lib/wealth/overview";
import { BudgetSavings } from "../allocation-list";
import { useBudgetPagePlan } from "../plan-provider";
import { BudgetBreakdown } from "./breakdown";
import { BudgetOverviewHero } from "./hero";
import { BudgetOverviewIncomePlan } from "./income-plan";
import { BudgetInsights } from "./insights";
import { BudgetPayday } from "./payday";

export const BudgetOverview = ({
    balanceHeading,
    breakdownHeading,
    savingsHeading,
    paydayHeading,
    children,
}: {
    balanceHeading: ReactNode;
    breakdownHeading: ReactNode;
    savingsHeading: ReactNode;
    paydayHeading: ReactNode;
    children: ReactNode;
}): JSX.Element | null => {
    const { data: plan } = useBudgetPagePlan();
    const query = useOverview();
    const flows = useOverviewFlows();
    const data = query.data;

    // The page cannot be composed until saved balances have loaded once.
    if (!data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );

    if (!plan) return null;

    const currency = data.reportingCurrency;

    // Resolve saved balances before comparing cash against bank activity.
    const sheet = balanceSheet(data, currency);
    const activity = overviewActivity(flows, currency, sheet.cash);

    const income = plan.monthlyIncome;
    const plannedSpend = plan.monthlyExpenses;
    const unallocated = income - plannedSpend;
    const actualSpend = activity.current.data?.outflow ?? 0;
    const amountLeft = plannedSpend - actualSpend;

    const remainingDays = dayjs().endOf("month").diff(dayjs(), "day");

    console.log("data", data);
    console.log("activity", activity);
    console.log("sheet", sheet);

    return (
        <div className="flex flex-col gap-7 py-3 lg:flex-row">
            <div className="space-y-5 lg:w-14/20">
                <BudgetOverviewHero
                    amountLeft={amountLeft}
                    spent={actualSpend}
                    budgeted={plannedSpend}
                    currency={currency}
                    remainingDays={remainingDays}
                    asOfDate={activity.current.data?.to ?? ""}
                />

                <BudgetInsights
                    plan={plan}
                    balanceHeading={balanceHeading}
                    breakdownHeading={breakdownHeading}
                />

                <div className="grid items-start gap-5 xl:grid-cols-2">
                    <BudgetSavings plan={plan} heading={savingsHeading} />

                    <BudgetPayday plan={plan} heading={paydayHeading} />
                </div>

                {children}
            </div>

            <Separator orientation="vertical" />

            <div className="space-y-5 lg:w-6/20">
                <BudgetOverviewIncomePlan
                    income={income}
                    currency={currency}
                    plannedSpending={plannedSpend}
                    plannedSavings={plan.monthlySavings}
                    unallocated={unallocated}
                />

                <BudgetBreakdown plan={plan} heading={breakdownHeading} />
            </div>
        </div>
    );
};
