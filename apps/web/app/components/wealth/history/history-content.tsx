"use client";

import { Tabs } from "@repo/design-system/components/tabs";
import type { JSX, ReactNode } from "react";
import { RecordsSample } from "@/app/components/loading/records";
import { useTabPage, useUrlTab } from "@/lib/navigation/use-url-tab";
import { useWealth } from "@/lib/wealth/client";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { HistoryTable } from "./history-table";
import type { HistoryCollection } from "./types";

const EMPTY_HISTORY: Record<
    HistoryCollection,
    { title: string; description: string }
> = {
    snapshots: {
        title: "Your history is starting",
        description:
            "Your first daily total will appear after the next automatic capture. Keep your accounts and asset values up to date to make your history useful.",
    },
    valuations: {
        title: "No asset values recorded",
        description:
            "Add a valuation to an asset to keep a record of how its value changes.",
    },
    liabilityPayments: {
        title: "No repayments recorded",
        description:
            "Repayments recorded against your liabilities will appear here.",
    },
};

/**
 * Keeps the selected history view in the URL and fetches the active collection page.
 *
 * @param props - The headings for each history collection and any contextual notice.
 */
export const HistoryContent = ({
    headers,
    notice,
}: {
    headers: Record<HistoryCollection, ReactNode>;
    notice: ReactNode;
}): JSX.Element => {
    const [view, setView] = useUrlTab<HistoryCollection>({
        values: ["snapshots", "valuations", "liabilityPayments"],
        defaultValue: "snapshots",
    });
    const [page, setPage] = useTabPage(view);
    const query = useWealth(page, "history");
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
                        label="Loading history…"
                        error={query.error}
                        retry={() => void query.refetch()}
                    >
                        <RecordsSample />
                    </LoadState>
                ) : (
                    <Section>
                        {headers[view]}

                        <SectionContent>
                            <RefreshNotice
                                error={query.error}
                                isFetching={query.isFetching}
                                retry={() => void query.refetch()}
                            />

                            {data[view].length ? (
                                <>
                                    <HistoryTable data={data} view={view} />

                                    <CollectionFooter
                                        {...data.pagination[view]}
                                        onPage={setPage}
                                    />
                                </>
                            ) : (
                                <EmptyState {...EMPTY_HISTORY[view]} />
                            )}

                            {notice}
                        </SectionContent>
                    </Section>
                )}
            </ViewTabsPanel>
        </Tabs>
    );
};
