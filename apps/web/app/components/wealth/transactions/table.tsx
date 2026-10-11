import type { CSSProperties } from "react";
import type { TransactionState } from "@/lib/transactions/types";
import { TransactionRow } from "./row";

export function TransactionsTable({ data }: { data: TransactionState }) {
    return (
        <>
            <div
                data-slot="table"
                className="mt-1 mb-6 w-full rounded-lg border border-kumo-line bg-kumo-tint/50 [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                style={
                    {
                        "--cols-wide":
                            "90px minmax(220px,100%) minmax(100px,300px) minmax(80px,200px) minmax(80px,120px) minmax(80px,120px) 40px",
                        "--row-h": "3rem",
                        "--cols-narrow": "minmax(0,1fr) auto 44px",
                    } as CSSProperties
                }
            >
                <div className="m-px hidden w-full grid-cols-(--cols) items-center gap-3 px-4 py-2.5 font-semibold text-base text-kumo-subtle xl:grid xl:gap-6">
                    <span>Date</span>
                    <span>Description</span>
                    <span>Account</span>
                    <span>Category</span>
                    <span>Debit</span>
                    <span>Credit</span>
                    <span className="sr-only">Review</span>
                </div>
                <div className="w-full rounded-lg border border-kumo-line bg-kumo-base">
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
            <div className="flex flex-wrap justify-between gap-3 text-kumo-subtle text-sm">
                <span>{data.total.toLocaleString()} transactions</span>
                <span>Bank feed · last synchronised records</span>
            </div>
        </>
    );
}
