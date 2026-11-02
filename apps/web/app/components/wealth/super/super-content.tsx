"use client";
import { Tabs } from "@repo/design-system/components/tabs";
import type { ReactNode } from "react";

import { useTabPage, useUrlTab } from "@/lib/navigation/use-url-tab";
import { useWealth } from "@/lib/wealth/client";

import { LoadState, RefreshNotice } from "../shared/load-state";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { SuperAccountsTable } from "./accounts-table";
import { ContributionsTable } from "./contributions-table";
import { SuperMetrics } from "./super-metrics";

export function SuperContent({
    headers,
    notice,
}: {
    headers: Record<"superAccounts" | "superContributions", ReactNode>;
    notice: ReactNode;
}) {
    const [view, setView] = useUrlTab({
        values: ["accounts", "contributions"],
        defaultValue: "accounts",
    });
    const [page, setPage] = useTabPage(view);
    const query = useWealth(page, "super");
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
                    <SuperMetrics data={data} />
                    <Tabs
                        value={view}
                        onValueChange={setView}
                        className="min-w-0 gap-5"
                    >
                        <ViewTabsList
                            label="Superannuation records"
                            items={[
                                { value: "accounts", label: "Accounts" },
                                {
                                    value: "contributions",
                                    label: "Contributions",
                                },
                            ]}
                        />
                        <ViewTabsPanel value="accounts">
                            <SuperAccountsTable
                                rows={data.superAccounts}
                                pagination={data.pagination.superAccounts}
                                onPage={setPage}
                                header={headers.superAccounts}
                            />
                        </ViewTabsPanel>
                        <ViewTabsPanel value="contributions">
                            <ContributionsTable
                                rows={data.superContributions}
                                pagination={data.pagination.superContributions}
                                onPage={setPage}
                                header={headers.superContributions}
                                onViewAccounts={() => setView("accounts")}
                            />
                        </ViewTabsPanel>
                    </Tabs>
                    {notice}
                </>
            )}
        </>
    );
}
