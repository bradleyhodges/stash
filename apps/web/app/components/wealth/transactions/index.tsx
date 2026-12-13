"use client";

import { cn } from "@repo/design-system/lib/utils";
import { useSearchParams } from "next/navigation";
import { type JSX, useMemo } from "react";
import { useTransactions } from "@/lib/transactions/client";
import { EmptyState } from "../shared/empty-state";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { LoadState } from "../shared/load-state";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { type TransactionFilterState, TransactionFilters } from "./filters";
import {
    initialTransactionFilters,
    transactionFilterUrl,
} from "./filters/state";
import { TransactionInsights } from "./insights";
import { TransactionPagination } from "./pagination";
import { TransactionsTable } from "./table";

/** Keeps transaction lists and insights synchronized with the current URL filters. */
export const TransactionsPage = (): JSX.Element => {
    const params = useSearchParams();
    const queryString = params.toString();
    const filters = useMemo(
        () => initialTransactionFilters(new URLSearchParams(queryString)),
        [queryString],
    );
    const applyFilters = (next: TransactionFilterState) => {
        // Next synchronizes useSearchParams with native history without a server-page request.
        window.history.replaceState(null, "", transactionFilterUrl(next));
    };
    const query = useTransactions(filters);
    const data = useMemo(() => query.data, [query.data]);

    return (
        <>
            <TransactionInsights
                filters={{
                    from: filters.from,
                    to: filters.to,
                    account: "",
                    accounts: filters.accounts,
                    categories: filters.categories,
                    search: filters.search,
                }}
            />

            <Section>
                <SectionHeader>
                    <div>
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Explore your activity</SectionTitle>

                            <HelpCallout>
                                <HelpCalloutTrigger aria-label="About exploring your activity" />

                                <HelpCalloutContent>
                                    <HelpCalloutHeader>
                                        <HelpCalloutTitle>
                                            Explore your activity
                                        </HelpCalloutTitle>

                                        <HelpCalloutClose />
                                    </HelpCalloutHeader>

                                    <HelpCalloutDescription>
                                        Search all saved bank-feed history, or
                                        narrow it by accounts, categories and
                                        dates. Choose dates to see cash-flow
                                        charts for that period. Reviewing a
                                        category changes how Stash organises it;
                                        it does not change the bank record or
                                        move money.
                                    </HelpCalloutDescription>
                                </HelpCalloutContent>
                            </HelpCallout>
                        </div>
                    </div>
                </SectionHeader>

                <SectionContent
                    className="space-y-0 p-0!"
                    aria-busy={query.isFetching}
                >
                    <TransactionFilters
                        value={filters}
                        data={data}
                        onChange={applyFilters}
                        busy={query.isFetching}
                    />

                    <div
                        className={cn(
                            "bg-kumo-tint/50 transition-all duration-150",
                            query.isFetching &&
                                "pointer-events-none animate-pulse opacity-50",
                        )}
                    >
                        {data && query.error && (
                            <LoadState
                                error={query.error}
                                retry={() => void query.refetch()}
                            />
                        )}

                        {!data ? (
                            <LoadState
                                error={query.error}
                                retry={() => void query.refetch()}
                            />
                        ) : (
                            <>
                                {data.transactions.length ? (
                                    <TransactionsTable data={data} />
                                ) : (
                                    <EmptyState
                                        title="No transactions match"
                                        description="Try a different account or date range. New bank records appear after your next successful sync."
                                    />
                                )}

                                <TransactionPagination
                                    page={data.page}
                                    total={data.totalEntries ?? data.total}
                                    grouped={
                                        data.totalEntries !== undefined &&
                                        data.totalEntries !== data.total
                                    }
                                    limit={data.limit}
                                    busy={query.isFetching}
                                    onLimit={(limit) =>
                                        applyFilters({
                                            ...filters,
                                            page: 1,
                                            limit,
                                        })
                                    }
                                    onPage={(page) =>
                                        applyFilters({ ...filters, page })
                                    }
                                />
                            </>
                        )}
                    </div>
                </SectionContent>
            </Section>
        </>
    );
};
