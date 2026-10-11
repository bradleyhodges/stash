"use client";
import { Tabs } from "@repo/design-system/components/tabs";
import { type ReactNode, useState } from "react";
import { useWealth } from "@/lib/wealth/client";
import { LoadState } from "../shared/load-state";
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
    const [page, setPage] = useState(1);
    const [view, setView] = useState<"holdings" | "trades" | "dividends">(
        "holdings",
    );
    const query = useWealth(page);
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
                    <InvestmentMetrics data={data} />
                    <Tabs
                        value={view}
                        onValueChange={(value) => setView(value as typeof view)}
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
                            />
                        </ViewTabsPanel>
                    </Tabs>
                    {notice}
                </>
            )}
        </>
    );
}
