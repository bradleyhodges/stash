import type { CSSProperties } from "react";
import type { TransactionState } from "@/lib/transactions/types";
import { OverviewRecentTransactionsRow } from "./row";

export function OverviewRecentTransactionsTable({
    data,
}: {
    data: TransactionState;
}) {
    return (
        <div
            data-slot="table"
            className="w-full space-y-1 bg-transparent! [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
            style={
                {
                    "--cols-wide":
                        "90px minmax(220px,1000px) minmax(100px,280px) minmax(80px,180px)",
                    "--row-h": "3rem",
                    "--cols-narrow": "minmax(0,1fr) auto 44px",
                } as CSSProperties
            }
        >
            <div className="hidden w-full grid-cols-(--cols) items-center gap-3 rounded-xl border border-kumo-line bg-accent px-4 py-2 text-base font-semibold text-kumo-subtle xl:grid xl:gap-6">
                <span>Date</span>
                <span>Description</span>
                <span>Account</span>
                <span className="text-right">Amount</span>
            </div>

            <div className="w-full bg-kumo-base">
                {data.transactions
                    // Ignore zero-dollar transactions
                    ?.filter((row) => row.amount !== 0)
                    // Show a maximum of 15 transactions
                    ?.slice(0, 15)
                    ?.map((row) => (
                        <OverviewRecentTransactionsRow
                            key={JSON.stringify([
                                row.connectionId,
                                row.accountId,
                                row.id,
                            ])}
                            transaction={row}
                        />
                    ))}
            </div>
        </div>
    );
}
