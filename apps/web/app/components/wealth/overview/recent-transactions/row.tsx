import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import type { JSX } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { BankLogo } from "../../shared/bank-logo";
import { TransactionMerchantCell } from "../../transactions/table/merchant";

/**
 * Formats amount direction consistently for transfers, debits and zero-value records.
 *
 * @param props - The transaction shown in the overview.
 */
export const OverviewRecentTransactionsRow = ({
    transaction: row,
}: {
    transaction: Transaction;
}): JSX.Element => {
    const incoming = row.transfer?.direction === "incoming";
    const isDebit = (row.amount ?? 0) < 0;
    const isZero = (row.amount ?? 0) === 0;

    return (
        <div
            id={row.anchorId}
            className="group text-body target:bg-info-soft grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-x-2 gap-y-1 border-b border-b-kumo-line/60 px-4 py-3 text-base transition-colors last:border-0 xl:gap-6 xl:py-1"
        >
            <span
                className="col-start-1 row-start-3 text-xs text-kumo-subtle xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="date-cell"
            >
                {row.status !== "pending" ? (
                    <time
                        dateTime={row.date?.slice(0, 10)}
                        className={incoming ? "sr-only" : undefined}
                    >
                        {dateLabel(row.date?.slice(0, 10))}
                    </time>
                ) : (
                    "—"
                )}
            </span>

            <TransactionMerchantCell
                transaction={row}
                className="col-span-2 col-start-1 row-start-1 flex min-w-0 flex-col xl:col-span-1 xl:col-start-auto xl:row-start-auto"
            />

            <span
                className="col-start-1 row-start-2 truncate text-xs text-kumo-subtle xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="account-cell"
            >
                <Link
                    href={`/accounts#account-${row.accountId}`}
                    prefetch={false}
                    scroll={false}
                    title={row.accountName}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-sm text-kumo-subtle transition-colors duration-150 group-hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                    <BankLogo
                        src={row.accountLogo}
                        containerClassName="size-5 rounded-full opacity-70 group-hover:opacity-100 transition-opacity duration-150"
                        className="size-4 rounded-full"
                        iconClassName="size-3"
                    />

                    <span className="truncate">{row.accountName}</span>
                </Link>
            </span>

            <span
                className={cn(
                    "col-start-2 row-span-3 row-start-2 text-right font-medium tabular-nums xl:col-start-auto xl:row-span-1 xl:row-start-auto",
                    isZero
                        ? "text-kumo-subtle/40"
                        : isDebit
                          ? "text-red-700 dark:text-red-400"
                          : "text-emerald-700 dark:text-emerald-400",
                )}
            >
                {money(row.amount, row.currency)}
            </span>
        </div>
    );
};
