"use client";

import { Separator } from "@repo/design-system/components/separator";
import type { ReactElement } from "react";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useCalendarPreferences } from "@/lib/wealth/calendar-preferences";
import type {
    CashBuffer,
    CategoryRow,
    SavingsSummary,
    SpendingPace,
} from "@/lib/wealth/overview";
import {
    balanceSheet,
    cashBuffer,
    categoryComparison,
    coveredMonths,
    debtSummary,
    goalOutlook,
    netWorthTrend,
    overviewInsights,
    rankGoals,
    savingsSummary,
    spendingPace,
    staleAccountCount,
    upcomingPayments,
} from "@/lib/wealth/overview";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { OverviewNotice } from "./data-notice";
import { DaysInQuarter } from "./days-in-quarter";
import { DebtsPanel } from "./debts-panel";
import { GoalsPanel } from "./goals-panel";
import { OverviewHeader } from "./header";
import { InsightsPanel } from "./insights";
import { NetWorthHero } from "./net-worth-hero";
import { useOverview } from "./overview-provider";
import { OverviewPulse } from "./pulse";
import {
    OverviewRecentTransactions,
    useOverviewRecentTransactions,
} from "./recent-transactions";
import { SpendingPanel } from "./spending-panel";
import { UpcomingPanel } from "./upcoming-panel";
import { useOverviewFlows } from "./use-overview-flows";
import { WealthDistribution } from "./wealth-distribution";

/**
 * Composes the overview from saved wealth, bank activity and the budget plan.
 *
 * Wealth data is required to render the page. Bank activity and the plan load
 * alongside it and fail independently, so one unavailable source only affects
 * the panels that depend on it.
 *
 * @returns The overview panels or the saved-wealth loading or retry state.
 */
export const OverviewContent = (): ReactElement => {
    const query = useOverview();
    const flows = useOverviewFlows();
    const plan = useBudgetPlan();
    const data = query.data;

    // Start these independent reads while the saved balances are still loading
    const recentTransactions = useOverviewRecentTransactions();
    const calendarPreferences = useCalendarPreferences();

    // The page cannot be composed until saved balances have loaded once.
    if (!data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );

    const currency = data.reportingCurrency;
    const { periods } = flows;

    // Resolve saved balances before comparing cash against bank activity.
    const sheet = balanceSheet(data, currency);
    const debts = debtSummary(data.liabilities, currency);
    const activity = overviewActivity(flows, currency, sheet.cash);
    const { data: planData, status: planStatus } = readReport(plan, currency);

    // Project the plan's next fortnight and each goal's outlook.
    const upcoming = planData
        ? upcomingPayments(planData.entries, planData.currency, planData.asOf)
        : null;
    const goals = planData
        ? rankGoals(
              planData.goals.map((goal) =>
                  goalOutlook(goal, planData.allocations, planData.asOf),
              ),
          )
        : null;

    // Hold insights until every source has answered, so the list does not reorder as it loads.
    const ready = [flows.current, flows.previous, flows.baseline, plan].every(
        settled,
    );
    const insights = ready
        ? overviewInsights({
              currency,
              periods,
              cash: sheet.cash,
              staleAccounts: staleAccountCount(data.accounts),
              trend: netWorthTrend(data.snapshots, "all", currency),
              pace: activity.pace,
              categories: activity.categories,
              savings: activity.savings.value,
              upcoming,
              goals: goals ?? [],
              debts,
          })
        : null;

    const retryFlows = () =>
        void Promise.all([
            flows.current.refetch(),
            flows.previous.refetch(),
            flows.baseline.refetch(),
        ]);

    return (
        <div className="relative z-5 w-full">
            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />

            <div className="flex w-full flex-col gap-5 2xl:flex-row 2xl:gap-10">
                {/* Left column */}

                <div className="space-y-10 2xl:w-9/12 2xl:py-12 2xl:pb-32 2xl:pl-7">
                    <div className="w-full space-y-6">
                        <OverviewHeader />

                        <OverviewPulse
                            periods={periods}
                            currency={currency}
                            cash={sheet.cash}
                            spent={activity.spent}
                            savings={activity.savings}
                            buffer={activity.buffer}
                            upcoming={{ value: upcoming, ...planStatus }}
                        />
                    </div>

                    <Separator className="my-6" />

                    <NetWorthHero
                        netWorth={data.summary.netWorth}
                        incomplete={data.summary.incomplete}
                        snapshots={data.snapshots}
                        partial={data.pagination.snapshots.hasMore}
                        sheet={sheet}
                        currency={currency}
                    />

                    <Separator className="mt-10 mb-9" />

                    <OverviewRecentTransactions query={recentTransactions} />

                    <Separator className="my-9" />

                    <SpendingPanel
                        periods={periods}
                        currency={currency}
                        pace={activity.pace}
                        spent={activity.current.data?.outflow ?? 0}
                        categories={activity.categories}
                        loading={activity.current.status.loading}
                        error={activity.current.error}
                        retry={retryFlows}
                        retrying={flows.current.isFetching}
                    />

                    <Separator className="my-9" />

                    <div className="grid items-stretch gap-5 lg:grid-cols-2">
                        <GoalsPanel
                            goals={goals}
                            error={plan.error}
                            retry={() => void plan.refetch()}
                            retrying={plan.isFetching}
                        />

                        <DebtsPanel debts={debts} currency={currency} />
                    </div>

                    <OverviewNotice
                        summary={data.summary}
                        currency={currency}
                    />
                </div>

                <Separator orientation="vertical" className="" />

                {/* Right column */}

                <div className="space-y-6 2xl:w-3/12 2xl:py-12 2xl:pr-7 2xl:pb-32">
                    <DaysInQuarter query={calendarPreferences} />

                    <InsightsPanel insights={insights} />

                    <WealthDistribution sheet={sheet} currency={currency} />

                    <UpcomingPanel
                        upcoming={upcoming}
                        error={plan.error}
                        retry={() => void plan.refetch()}
                        retrying={plan.isFetching}
                    />
                </div>
            </div>
        </div>
    );
};

type PulseMetric<T> = OverviewReport<never>["status"] & { value: T | null };
type OverviewActivity = {
    current: OverviewReport<
        NonNullable<ReturnType<typeof useOverviewFlows>["current"]["data"]>
    >;
    pace: SpendingPace | null;
    categories: CategoryRow[];
    spent: PulseMetric<{ outflow: number; pace: SpendingPace | null }>;
    savings: PulseMetric<SavingsSummary>;
    buffer: PulseMetric<CashBuffer>;
};

/** Compares available bank activity and attaches the originating query's state to each pulse value. */
export const overviewActivity = (
    flows: ReturnType<typeof useOverviewFlows>,
    currency: string,
    cash: number,
): OverviewActivity => {
    const { periods } = flows;
    const current = readReport(flows.current, currency);
    const { data: previous } = readReport(flows.previous, currency);
    const baseline = readReport(flows.baseline, currency);

    // Missing months contribute neither a spending baseline nor a savings comparison.
    const months = baseline.data
        ? coveredMonths(baseline.data, periods.baseline.months)
        : 0;
    const pace =
        current.data && previous
            ? spendingPace(current.data, previous, periods.today)
            : null;
    const categories = current.data
        ? categoryComparison(
              current.data,
              baseline.data,
              months,
              periods.current,
          )
        : [];
    const savings =
        baseline.data && months >= 1 ? savingsSummary(baseline.data) : null;
    const buffer = baseline.data
        ? cashBuffer(cash, baseline.data, months)
        : null;

    return {
        current,
        pace,
        categories,
        spent: {
            value: current.data
                ? { outflow: current.data.outflow, pace }
                : null,
            ...current.status,
        },
        savings: { value: savings, ...baseline.status },
        buffer: { value: buffer, ...baseline.status },
    };
};

/**
 * Whether a query has finished its first attempt, successfully or not.
 *
 * @param query - The query's data and error.
 * @returns True once the query has data or has failed.
 */
const settled = (query: { data?: unknown; error?: Error | null }) =>
    query.data !== undefined || !!query.error;

type OverviewReport<T> = {
    data: T | undefined;
    error: Error | null;
    status: { loading: boolean; failed: boolean };
};

/**
 * Reads the report for the active currency, keeping cached data usable during a failed refresh.
 *
 * @param query - The report and any query error.
 * @param currency - The currency required for dashboard comparisons.
 */
const readReport = <T extends { currency: string }>(
    query: { data: T | undefined; error: Error | null },
    currency: string,
): OverviewReport<T> => {
    const data = query.data?.currency === currency ? query.data : undefined;
    const error = data ? null : query.error;

    return {
        data,
        error,
        status: { loading: !data && !error, failed: !!error },
    };
};
