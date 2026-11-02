"use client";

import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { md5 } from "js-md5";
import Link from "next/link";

import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";

import { BankLogo } from "../shared/bank-logo";
import { TransactionMerchantCell } from "./merchant-cell";
import { ReviewTransaction } from "./review-dialog";

export function TransactionRow({
    transaction: row,
    categories,
}: {
    transaction: Transaction;
    categories: TransactionCategory[];
}) {
    const id = md5(JSON.stringify([row.connectionId, row.accountId, row.id]));
    const incoming = row.transfer?.direction === "incoming";

    return (
        <div
            id={`transaction-${id}`}
            className="group text-body target:bg-info-soft grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-x-2 gap-y-1 border-b border-b-kumo-line/60 px-4 py-3 text-base transition-colors last:border-0 focus-within:bg-primary/5 hover:bg-primary/5 xl:gap-6 xl:py-1"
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

            <TransactionMerchantCell transaction={row} />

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
                className="col-start-1 row-start-4 xl:col-start-auto xl:row-start-auto"
                data-slot="category-cell"
            >
                <Badge className="gap-1.5 bg-muted text-foreground">
                    {row.categoryColour && (
                        <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.categoryColour }}
                        />
                    )}
                    {row.transfer || row.isTransfer ? "Transfer" : row.category}
                </Badge>
            </span>

            <TransactionAmounts transaction={row} />

            <span
                className="col-start-3 row-span-4 row-start-1 xl:col-start-auto xl:row-span-1 xl:row-start-auto"
                data-slot="review-cell"
            >
                <ReviewTransaction categories={categories} transaction={row} />
            </span>
        </div>
    );
}

function TransactionAmounts({
    transaction: row,
}: {
    transaction: Transaction;
}) {
    const isDebit = (row.amount ?? 0) < 0;
    const isZero = (row.amount ?? 0) === 0;

    return (
        <>
            <span
                className={cn(
                    "col-start-2 row-span-3 row-start-2 text-right font-medium tabular-nums xl:col-start-auto xl:row-span-1 xl:row-start-auto xl:text-left",
                    isZero
                        ? "text-kumo-subtle/40"
                        : isDebit
                          ? "text-red-700 dark:text-red-400"
                          : "",
                )}
            >
                {isDebit && money(row.amount, row.currency)}
            </span>

            <span
                className={cn(
                    "col-start-2 row-span-3 row-start-2 text-right font-medium tabular-nums xl:col-start-auto xl:row-span-1 xl:row-start-auto xl:text-left",
                    isZero
                        ? "text-kumo-subtle"
                        : !isDebit
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "",
                )}
            >
                {!isDebit && money(row.amount, row.currency)}
            </span>
        </>
    );
}
