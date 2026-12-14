"use client";

import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/button";
import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { Skeleton } from "skullet/react";
import { TRANSIENT_SHAPE_ID } from "@/app/components/loading";
import { useTransactions } from "@/lib/transactions/client";
import { EmptyState } from "../../shared/empty-state";
import { LoadState, RefreshNotice } from "../../shared/load-state";
import { TRANSACTION_SAMPLE } from "../../transactions/table/sample";
import { OverviewRecentTransactionsTable } from "./table";

type RecentTransactionsQuery = ReturnType<typeof useTransactions>;

/**
 * Starts the recent transaction query without depending on saved balances.
 *
 * @returns The latest fortnight of transactions and its refresh state.
 */
export const useOverviewRecentTransactions = (): RecentTransactionsQuery => {
    // Resolve the range from a single local date to keep the bounds aligned at midnight
    const today = dayjs();

    return useTransactions({
        from: today.subtract(14, "day").format("YYYY-MM-DD"),
        to: today.format("YYYY-MM-DD"),
    });
};

/**
 * Reveals recent activity and retains the table during background updates.
 *
 * @param props - The dashboard's recent transaction query.
 * @returns The recent activity panel with its loading and retry states.
 */
export const OverviewRecentTransactions = ({
    query,
}: {
    query: RecentTransactionsQuery;
}): ReactElement => {
    // Skip zero-value rows before taking the display limit
    const rows = query.data?.transactions
        .filter((row) => row.amount !== 0)
        .slice(0, 15);

    const retry = () => void query.refetch();

    return (
        <section>
            <div className="mb-4 flex flex-row items-center justify-between gap-2">
                <h2 className="text-[18px]! font-bold">Recent transactions</h2>

                <p className="text-[15px]! font-normal">
                    <Link href="/bills" className="w-full hover:no-underline!">
                        <Button
                            variant="ghost"
                            className="group/button h-8 min-h-0! w-full items-center justify-center gap-1 py-0.5 text-center hover:bg-primary/10 hover:text-primary"
                        >
                            View all
                            <IconArrowRight
                                stroke={3}
                                className="size-4 opacity-30 transition-[opacity,translate] duration-200 group-hover/button:translate-x-0.5 group-hover/button:opacity-100"
                            />
                        </Button>
                    </Link>
                </p>
            </div>

            {rows && query.error && (
                <RefreshNotice
                    error={query.error}
                    retry={retry}
                    isFetching={query.isFetching}
                />
            )}

            <Skeleton
                id={TRANSIENT_SHAPE_ID}
                data={rows}
                sample={TRANSACTION_SAMPLE}
                label="Loading recent transactions"
                error={
                    !rows &&
                    query.error && (
                        <LoadState error={query.error} retry={retry} />
                    )
                }
                empty={rows?.length === 0}
                emptyMessage={
                    <EmptyState
                        title="No transactions match"
                        description="Try a different account or date range. New bank records appear after your next successful sync."
                    />
                }
            >
                {(transactions) => (
                    <OverviewRecentTransactionsTable
                        transactions={transactions}
                    />
                )}
            </Skeleton>
        </section>
    );
};
