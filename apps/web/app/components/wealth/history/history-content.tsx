"use client";
import { Tabs } from "@repo/design-system/components/tabs";
import type { ReactNode } from "react";
import { useTabPage, useUrlTab } from "@/lib/navigation/use-url-tab";
import { useWealth } from "@/lib/wealth/client";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { LoadState } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { HistoryTable } from "./history-table";
import type { HistoryCollection } from "./types";

export function HistoryContent({
    headers,
    notice,
}: {
    headers: Record<HistoryCollection, ReactNode>;
    notice: ReactNode;
}) {
    const [view, setView] = useUrlTab<HistoryCollection>({
        values: ["snapshots", "valuations", "liabilityPayments"],
        defaultValue: "snapshots",
    });
    const [page, setPage] = useTabPage(view);
    const query = useWealth(page);
    const data = query.data;
    return (
        <Tabs value={view} onValueChange={setView} className="gap-5">
            <ViewTabsList
                label="History records"
                items={[
                    { value: "snapshots", label: "Net worth" },
                    { value: "valuations", label: "Asset values" },
                    { value: "liabilityPayments", label: "Repayments" },
                ]}
            />
            <ViewTabsPanel value={view}>
                {!data ? (
                    <LoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                ) : !data[view].length ? (
                    <EmptyState
                        title="No history yet"
                        description="Record a net worth snapshot, valuation or repayment to start building your history."
                    />
                ) : (
                    <Section>
                        {headers[view]}
                        <SectionContent>
                            <HistoryTable data={data} view={view} />
                            <CollectionFooter
                                {...data.pagination[view]}
                                onPage={setPage}
                            />
                            {notice}
                        </SectionContent>
                    </Section>
                )}
            </ViewTabsPanel>
        </Tabs>
    );
}
