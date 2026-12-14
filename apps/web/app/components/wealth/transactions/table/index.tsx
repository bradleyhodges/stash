import type { CSSProperties, JSX } from "react";
import type { TransactionState } from "@/lib/transactions/types";
import { TransactionRow } from "./row";
import { TRANSACTION_SAMPLE } from "./sample";

/** The initial sample shares the table's breakpoints but has no review dialogs. */
export const TransactionsTable = (
    props: { data: TransactionState } | { sample: true },
): JSX.Element => {
    const rows =
        "sample" in props ? TRANSACTION_SAMPLE : props.data.transactions;

    return (
        <div
            data-slot="table"
            className="w-full rounded-lg border border-x-0 border-kumo-line bg-surface-secondary [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)] dark:bg-kumo-elevated"
            style={
                {
                    "--cols-wide":
                        "90px minmax(220px,100%) minmax(100px,280px) minmax(80px,180px) minmax(80px,110px) minmax(80px,110px) 40px",
                    "--row-h": "3rem",
                    "--cols-narrow": "minmax(0,1fr) auto",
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
                {rows.map((row) => (
                    <TransactionRow
                        key={JSON.stringify([
                            row.connectionId,
                            row.accountId,
                            row.id,
                        ])}
                        transaction={row}
                        categories={
                            "data" in props ? props.data.categories : undefined
                        }
                    />
                ))}
            </div>
        </div>
    );
};
