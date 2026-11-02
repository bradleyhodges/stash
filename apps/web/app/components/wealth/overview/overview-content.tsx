"use client";

import type { ReactNode } from "react";

import { LoadState } from "../shared/load-state";
import { AccountsGlance } from "./accounts-glance";
import { BalanceBreakdown } from "./balance-breakdown";
import { NetWorthChart } from "./net-worth-chart";
import { useOverview } from "./overview-provider";
import { OverviewSummary } from "./summary";

export function OverviewContent({
    netWorthHeader,
    breakdownHeading,
    accountsTitle,
    accountsAction,
    cashFlow,
}: {
    netWorthHeader: ReactNode;
    breakdownHeading: ReactNode;
    accountsTitle: ReactNode;
    accountsAction: ReactNode;
    cashFlow: ReactNode;
}) {
    const query = useOverview();
    const data = query.data;
    if (!data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );

    return (
        <>
            {query.error && (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            )}
            <OverviewSummary
                summary={data.summary}
                currency={data.reportingCurrency}
            />
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
                <NetWorthChart
                    snapshots={data.snapshots}
                    currency={data.reportingCurrency}
                    partial={data.pagination.snapshots.hasMore}
                    sectionHeader={netWorthHeader}
                />
                <BalanceBreakdown
                    summary={data.summary}
                    currency={data.reportingCurrency}
                    accounts={data.pagination.accounts.total}
                    heading={breakdownHeading}
                />
            </div>
            {cashFlow}
            <AccountsGlance
                accounts={data.accounts}
                total={data.pagination.accounts.total}
                title={accountsTitle}
                actions={accountsAction}
            />
            <p className="text-sm leading-5 text-kumo-subtle">
                Figures use the latest saved values. A refreshed page reads the
                cache; bank synchronisation runs separately.
            </p>
        </>
    );
}
