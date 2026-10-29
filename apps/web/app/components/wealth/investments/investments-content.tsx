"use client";
import { Tabs } from "@repo/design-system/components/tabs";
import type { ReactNode } from "react";

import { useTabPage, useUrlTab } from "@/lib/navigation/use-url-tab";
import { useWealth } from "@/lib/wealth/client";

import { LoadState, RefreshNotice } from "../shared/load-state";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { DistributionsTable } from "./distributions-table";
import { HoldingsTable } from "./holdings-table";
import { InvestmentMetrics } from "./investments-metrics";
import { TradesTable } from "./trades-table";

export function InvestmentsContent({
    headers,
    notice,
}: {
    headers: Record<"holdings" | "trades" | "dividends", ReactNode>;
    notice: ReactNode;
}) {
    const [view, setView] = useUrlTab({
        values: ["holdings", "trades", "dividends"],
        defaultValue: "holdings",
    });
    const [page, setPage] = useTabPage(view);
    const query = useWealth(page, "investments");
    const data = query.data;

    return (
        <>
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <RefreshNotice
                        error={query.error}
                        isFetching={query.isFetching}
                        retry={() => void query.refetch()}
                    />
                    <InvestmentMetrics data={data} />
                    <Tabs
                        value={view}
                        onValueChange={setView}
                        className="min-w-0 gap-5"
                    >
                        <ViewTabsList
                            label="Investment records"
                            items={[
                                { value: "holdings", label: "Holdings" },
                                { value: "trades", label: "Trades" },
                                {
                                    value: "dividends",
                                    label: "Dividends & distributions",
                                },
                            ]}
                        />
                        <ViewTabsPanel value="holdings">
                            <HoldingsTable
                                rows={data.holdings}
                                pagination={data.pagination.holdings}
                                onPage={setPage}
                                header={headers.holdings}
                            />
                        </ViewTabsPanel>
                        <ViewTabsPanel value="trades">
                            <TradesTable
                                rows={data.trades}
                                pagination={data.pagination.trades}
                                onPage={setPage}
                                header={headers.trades}
                            />
                        </ViewTabsPanel>
                        <ViewTabsPanel value="dividends">
                            <DistributionsTable
                                rows={data.dividends}
                                pagination={data.pagination.dividends}
                                onPage={setPage}
                                header={headers.dividends}
                                onViewHoldings={() => setView("holdings")}
                            />
                        </ViewTabsPanel>
                    </Tabs>
                    {notice}
                </>
            )}
        </>
    );
}
