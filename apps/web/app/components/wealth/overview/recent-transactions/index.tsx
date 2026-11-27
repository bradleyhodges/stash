"use client";

import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { useMemo } from "react";
import { useTransactions } from "@/lib/transactions/client";
import { EmptyState } from "../../shared/empty-state";
import { LoadState } from "../../shared/load-state";
import { OverviewRecentTransactionsTable } from "./table";

export const OverviewRecentTransactions = () => {
    const filters = {
        from: dayjs().subtract(14, "day").format("YYYY-MM-DD"),
        to: dayjs().format("YYYY-MM-DD"),
    };
    const query = useTransactions(filters);
    const data = useMemo(() => query.data, [query.data]);

    return (
        <section>
            <div className="mb-4 flex flex-row items-center justify-between gap-2">
                <h2 className="text-[18px]! font-bold">Recent transactions</h2>

                <p className="text-[15px]! font-normal">
                    <Link href="/bills" className="w-full hover:no-underline!">
                        <Button
                            variant="ghost"
                            className="group/button h-8! min-h-0! w-full items-center justify-center gap-1 py-0.5! text-center hover:bg-primary/10! hover:text-primary!"
                        >
                            View all
                            <IconArrowRight
                                stroke={3}
                                className="size-4 opacity-30 transition-all duration-200 group-hover/button:translate-x-0.5 group-hover/button:opacity-100"
                            />
                        </Button>
                    </Link>
                </p>
            </div>

            <div
                className={cn(
                    "transition-all duration-150",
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
                ) : data.transactions.length ? (
                    <OverviewRecentTransactionsTable data={data} />
                ) : (
                    <EmptyState
                        title="No transactions match"
                        description="Try a different account or date range. New bank records appear after your next successful sync."
                    />
                )}
            </div>
        </section>
    );
};
