"use client";

import { type ReactNode, useState } from "react";
import {
    accountHealth,
    filterAccounts,
    groupAccounts,
} from "@/lib/wealth/account-view";
import { CollectionFooter } from "../shared/collection-footer";
import { LoadState } from "../shared/load-state";
import { Metrics } from "../shared/metrics";
import { Notice } from "../shared/notice";
import { Section, SectionContent } from "../shared/section";
import { AccountsList } from "./accounts-list";
import { useAccounts } from "./accounts-provider";
import { type AccountFilters, FormFilters } from "./form-filters";

const initialFilters: AccountFilters = { search: "", health: "all", type: "" };

export function AccountsContent({
    sectionHeader,
}: {
    sectionHeader: ReactNode;
}) {
    const { query, setPage, missingRecord } = useAccounts();
    const [filters, setFilters] = useState(initialFilters);
    const [collapsed, setCollapsed] = useState<string[]>([]);
    const accounts = query.data?.accounts ?? [];
    const groups = groupAccounts(
        filterAccounts(accounts, filters.search, filters.health, filters.type),
    );
    const visible = groups.reduce((sum, [, rows]) => sum + rows.length, 0);
    const attention = accounts.filter(
        (account) => accountHealth(account) !== "recent",
    ).length;
    const collapsedGroups = new Set(collapsed);
    const allCollapsed =
        groups.length > 0 &&
        groups.every(([name]) => collapsedGroups.has(name));
    const reset = () => {
        setFilters(initialFilters);
        setCollapsed([]);
    };

    return (
        <>
            {missingRecord && (
                <Notice>The linked account is no longer available.</Notice>
            )}
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.error && (
                        <Notice>
                            The refresh failed. These are the last loaded
                            balances. Try refreshing again.
                        </Notice>
                    )}
                    <Metrics
                        items={[
                            {
                                label: "Accounts",
                                value: query.data.pagination.accounts.total,
                                detail: "Across your connected bank feeds",
                            },
                            {
                                label: "Banks connected",
                                value: groupAccounts(accounts).length,
                                detail: "Expand a group to see its accounts",
                            },
                            {
                                label: "Need attention",
                                value: attention,
                                detail: attention
                                    ? "Older or unavailable balances"
                                    : "All balances were recently observed",
                                help: "A balance needs attention if it is unavailable, marked stale by the feed, or was last observed more than two days ago. Refresh reads the latest saved data; bank synchronisation runs separately.",
                            },
                        ]}
                    />
                    <Section>
                        {sectionHeader}
                        <SectionContent className="space-y-0 p-0!">
                            <FormFilters
                                accounts={accounts}
                                filters={filters}
                                onChange={(next) => {
                                    setFilters(next);
                                    setCollapsed([]);
                                }}
                                onReset={reset}
                                hasGroups={groups.length > 0}
                                allCollapsed={allCollapsed}
                                onToggleAll={() =>
                                    setCollapsed(
                                        allCollapsed
                                            ? []
                                            : groups.map(([name]) => name),
                                    )
                                }
                            />
                            <AccountsList
                                groups={groups}
                                hasAccounts={accounts.length > 0}
                                collapsed={collapsed}
                                onToggle={(institution) =>
                                    setCollapsed((current) =>
                                        current.includes(institution)
                                            ? current.filter(
                                                  (name) =>
                                                      name !== institution,
                                              )
                                            : [...current, institution],
                                    )
                                }
                                onReset={reset}
                            />
                            <CollectionFooter
                                {...query.data.pagination.accounts}
                                onPage={(next) => {
                                    setPage(next);
                                    reset();
                                }}
                                visible={visible}
                            />
                        </SectionContent>
                    </Section>

                    <Notice>
                        Balances are read from your saved bank-feed data.
                        Refreshing this page does not start a new bank sync.
                    </Notice>
                </>
            )}
        </>
    );
}
