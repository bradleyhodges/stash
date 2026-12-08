"use client";

import dayjs from "@repo/dayjs";
import { IconCalendarWeek } from "@tabler/icons-react";
import { overviewActivity } from "@/app/components/wealth/overview/overview-content";
import { useOverview } from "@/app/components/wealth/overview/overview-provider";
import { useOverviewFlows } from "@/app/components/wealth/overview/use-overview-flows";
import { LoadState } from "@/app/components/wealth/shared/load-state";
import { money } from "@/lib/wealth/format";
import { balanceSheet } from "@/lib/wealth/overview";
import { useBudgetPagePlan } from "../../plan-provider";

export const AmountLeft = () => {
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
    const _surplus = income - plannedSpend;
    const actualSpend = activity.current.data?.outflow ?? 0;
    const amountLeft = plannedSpend - actualSpend;

    const remainingDays = dayjs().endOf("month").diff(dayjs(), "day");

    return (
        <div className="flex flex-col gap-3">
            <p className="mt-2 text-[clamp(2rem,3.65vw,2.7rem)] font-bold tracking-tight">
                {money(amountLeft, plan.currency)}
            </p>

            <div className="flex flex-row items-center gap-1.5 font-semibold tracking-tight text-[#334d70]">
                <IconCalendarWeek stroke={2} className="size-4" />
                <span className="text-xs">
                    {remainingDays} days left in {dayjs().format("MMMM")}
                </span>
            </div>
        </div>
    );
};
