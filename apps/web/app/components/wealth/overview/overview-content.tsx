"use client";

import { Separator } from "@repo/design-system/components/separator";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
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
import { OverviewRecentTransactions } from "./recent-transactions";
import { SpendingPanel } from "./spending-panel";
import { UpcomingPanel } from "./upcoming-panel";
import { useOverviewFlows } from "./use-overview-flows";
import { WealthDistribution } from "./wealth-distribution";

/** Two-column rows on wide screens, with the narrower column fixed at a readable width. */
const _ROW =
    "grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(320px,1fr)]";

/**
 * Whether a query has finished its first attempt, successfully or not.
 *
 * @param query - The query's data and error.
 * @returns True once the query has data or has failed.
 */
const settled = (query: { data?: unknown; error?: Error | null }) =>
    query.data !== undefined || !!query.error;

/**
 * Keeps a report only when it is in the reporting currency.
 *
 * Figures in different currencies are never compared, so a report captured
 * before a currency change is ignored until its replacement arrives.
 *
 * @param report - The report, if loaded.
 * @param currency - The reporting currency.
 * @returns The report, or undefined when absent or in another currency.
 */
const inCurrency = <T extends { currency: string }>(
    report: T | undefined,
    currency: string,
): T | undefined => (report?.currency === currency ? report : undefined);

/**
 * Composes the overview from saved wealth, bank activity and the budget plan.
 *
 * Wealth data is required to render the page. Bank activity and the plan load
 * alongside it and fail independently, so one unavailable source only affects
 * the panels that depend on it.
 */
export const OverviewContent = () => {
    const query = useOverview();
    const flows = useOverviewFlows();
    const plan = useBudgetPlan();
    const data = query.data;

    // The page cannot be composed until saved balances have loaded once.
    if (!data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );

    const currency = data.reportingCurrency;
    const { periods } = flows;

    // Discard any report that is not in the reporting currency.
    const current = inCurrency(flows.current.data, currency);
    const previous = inCurrency(flows.previous.data, currency);
    const baseline = inCurrency(flows.baseline.data, currency);
    const planData = inCurrency(plan.data, currency);

    // Derive the balance sheet and debt ranking from saved records.
    const sheet = balanceSheet(data, currency);
    const debts = debtSummary(data.liabilities, currency);

    // Compare this month's activity with last month and a typical month.
    const months = baseline
        ? coveredMonths(baseline, periods.baseline.months)
        : 0;
    const pace =
        current && previous
            ? spendingPace(current, previous, periods.today)
            : null;
    const categories = current
        ? categoryComparison(current, baseline, months, periods.current)
        : [];
    const savings = baseline && months >= 1 ? savingsSummary(baseline) : null;
    const buffer = baseline ? cashBuffer(sheet.cash, baseline, months) : null;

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
              pace,
              categories,
              savings,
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
                            spent={{
                                value: current
                                    ? { outflow: current.outflow, pace }
                                    : null,
                                loading: !current && !flows.current.error,
                                failed: !current && !!flows.current.error,
                            }}
                            savings={{
                                value: savings,
                                loading: !baseline && !flows.baseline.error,
                                failed: !baseline && !!flows.baseline.error,
                            }}
                            buffer={{
                                value: buffer,
                                loading: !baseline && !flows.baseline.error,
                                failed: !baseline && !!flows.baseline.error,
                            }}
                            upcoming={{
                                value: upcoming,
                                loading: !planData && !plan.error,
                                failed: !planData && !!plan.error,
                            }}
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

                    <OverviewRecentTransactions />

                    <Separator className="my-9" />

                    <SpendingPanel
                        periods={periods}
                        currency={currency}
                        pace={pace}
                        spent={current?.outflow ?? 0}
                        categories={categories}
                        loading={!current && !flows.current.error}
                        error={current ? null : flows.current.error}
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
                    <DaysInQuarter />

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
