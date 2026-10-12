"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useTransactions } from "@/lib/transactions/client";
import { TransactionInsights } from "../cash-flow/transaction-insights";
import { EmptyState } from "../shared/empty-state";
import { LoadState } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import {
    initialTransactionFilters,
    transactionFilterUrl,
} from "./filter-state";
import { type TransactionFilterState, TransactionFilters } from "./filters";
import { TransactionPagination } from "./pagination";
import { TransactionsTable } from "./table";

export function TransactionsContent({
    filterHeader,
    insightsHeader,
}: {
    filterHeader: ReactNode;
    insightsHeader: ReactNode;
}) {
    const params = useSearchParams();
    const router = useRouter();
    const [filters, setFilters] = useState(() =>
        initialTransactionFilters(new URLSearchParams(params.toString())),
    );
    const applyFilters = (next: TransactionFilterState) => {
        setFilters(next);
        router.replace(transactionFilterUrl(next), { scroll: false });
    };
    const query = useTransactions(filters);
    const data = query.data;
    return (
        <>
            <Section>
                {filterHeader}
                <SectionContent>
                    <TransactionFilters
                        value={filters}
                        data={data}
                        onChange={applyFilters}
                        busy={query.isFetching}
                    />
                </SectionContent>
            </Section>
            <TransactionInsights
                filters={{
                    from: filters.from,
                    to: filters.to,
                    account: "",
                    accounts: filters.accounts,
                    categories: filters.categories,
                    search: filters.search,
                }}
                sectionHeader={insightsHeader}
            />
            <section aria-busy={query.isFetching}>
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
                                applyFilters({ ...filters, page: 1, limit })
                            }
                            onPage={(page) =>
                                applyFilters({ ...filters, page })
                            }
                        />
                    </>
                )}
            </section>
        </>
    );
}
