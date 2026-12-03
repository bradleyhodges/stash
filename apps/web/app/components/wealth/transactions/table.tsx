import type { CSSProperties } from "react";

import type { TransactionState } from "@/lib/transactions/types";

import { TransactionRow } from "./row";

export function TransactionsTable({ data }: { data: TransactionState }) {
    return (
        <div
            data-slot="table"
            className="w-full rounded-lg border border-x-0 border-kumo-line bg-surface-secondary [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
            style={
                {
                    "--cols-wide":
                        "90px minmax(220px,100%) minmax(100px,280px) minmax(80px,180px) minmax(80px,110px) minmax(80px,110px) 40px",
                    "--row-h": "3rem",
                    "--cols-narrow": "minmax(0,1fr) auto 44px",
                } as CSSProperties
            }
        >
            <div className="hidden w-full grid-cols-(--cols) items-center gap-3 px-4 py-2.5 text-base font-semibold text-kumo-subtle xl:grid xl:gap-6">
                <span>Date</span>
                <span>Description</span>
                <span>Account</span>
                <span>Category</span>
                <span>Debit</span>
                <span>Credit</span>
                <span className="sr-only">Review</span>
            </div>

            <div className="w-full rounded-lg border-t border-t-kumo-line bg-kumo-base">
                {data.transactions.map((row) => (
                    <TransactionRow
                        key={JSON.stringify([
                            row.connectionId,
                            row.accountId,
                            row.id,
                        ])}
                        transaction={row}
                        categories={data.categories}
                    />
                ))}
            </div>
        </div>
    );
}
