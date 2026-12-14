"use client";

import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import type { JSX } from "react";
import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { BankLogo } from "../../shared/bank-logo";
import { CategoryIcon } from "../../shared/category-icon";
import { ReviewTransaction } from "../review-dialog";
import { TransactionMerchantCell } from "./merchant";

/** Keep field placement aligned with the wide table header. Samples omit review controls. */
export const TransactionRow = ({
    transaction: row,
    categories,
}: {
    transaction: Transaction;
    categories?: TransactionCategory[];
}): JSX.Element => {
    const isDebitAmount = (row.amount ?? 0) < 0;
    const isZeroAmount = (row.amount ?? 0) === 0;

    return (
        <div
            id={row.anchorId}
            className={cn(
                "group/row text-body target:bg-info-soft relative min-h-(--row-h,3rem) scroll-mt-6 items-center border-b border-b-kumo-line/60 px-4.5 py-4 text-base transition-colors last:border-0 focus-within:bg-primary/5 hover:bg-primary/5 xl:px-4 xl:py-1",
                "xl:*:col-span-auto! xl:*:row-span-auto! grid grid-cols-(--cols) gap-x-4 xl:gap-6 xl:*:col-start-auto! xl:*:col-end-auto! xl:*:row-start-auto! xl:*:row-end-auto! xl:*:block!",
                "data-[transfer-direction=incoming]:bg-kumo-tint xl:data-[transfer-direction=incoming]:bg-transparent",
                "max-xl:has-[[data-slot=review-cell]_button:focus-visible]:pr-16",
            )}
            data-pending={row.status === "pending"}
            data-transfer={row.transfer ? "true" : "false"}
            data-transfer-direction={row.transfer?.direction}
            data-type={isDebitAmount ? "debit" : "credit"}
        >
            {/** Date */}
            <span
                className="col-start-1 row-start-1 -mt-1 mb-1.5 text-xs text-kumo-subtle group-data-[pending=true]/row:hidden xl:mt-0 xl:mb-0 xl:text-base xl:group-data-[pending=true]/row:block"
                data-slot="date-cell"
            >
                {row.status !== "pending" ? (
                    <time
                        dateTime={row.date?.slice(0, 10)}
                        className={
                            row.transfer?.direction === "incoming"
                                ? "sr-only"
                                : undefined
                        }
                    >
                        {dateLabel(row.date?.slice(0, 10))}
                    </time>
                ) : (
                    "—"
                )}
            </span>

            {/** Merchant/bank name and transaction description */}
            <TransactionMerchantCell
                transaction={row}
                className="relative z-2 col-span-2 col-start-1 row-start-2 -ml-1 flex min-w-0 flex-col group-data-[pending=true]/row:row-start-1 group-data-[transfer-direction=incoming]/row:row-start-1 group-data-[transfer-direction=incoming]/row:pl-3 xl:ml-0 xl:pl-0"
            />

            {/** Account */}
            <span
                className="col-start-1 row-start-3 hidden truncate text-xs text-kumo-subtle group-data-[pending=false]/row:row-start-2 xl:block xl:text-base"
                data-slot="account-cell"
            >
                <Link
                    href={`/accounts#account-${row.accountId}`}
                    prefetch={false}
                    scroll={false}
                    title={row.accountName}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-sm text-kumo-subtle transition-colors duration-150 group-hover/row:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                    <BankLogo
                        src={row.accountLogo}
                        containerClassName="size-5 rounded-full opacity-70 group-hover/row:opacity-100 transition-opacity duration-150"
                        className="size-4 rounded-full"
                        iconClassName="size-3"
                    />

                    <span className="truncate">{row.accountName}</span>
                </Link>
            </span>

            {/** Category */}
            <span
                className="col-span-1 col-start-1 row-start-3 -ml-1 hidden group-data-[pending=false]/row:row-start-2 xl:col-end-auto xl:ml-0 xl:block"
                data-slot="category-cell"
            >
                <Badge className="gap-1.5 bg-muted text-foreground">
                    <CategoryIcon
                        category={{
                            icon: row.categoryIcon,
                            colour: row.categoryColour,
                        }}
                    />

                    {row.transfer || row.isTransfer ? "Transfer" : row.category}
                </Badge>
            </span>

            {/** Debit amount */}
            <span
                className={cn(
                    "col-span-1 col-start-3 row-start-1 hidden text-right font-flex font-medium group-data-[pending=false]/row:row-span-2 group-data-[type=debit]/row:block xl:row-span-1 xl:row-end-auto xl:block xl:text-left",
                    isZeroAmount
                        ? "text-kumo-subtle/40"
                        : isDebitAmount
                          ? "text-red-700 dark:text-red-400"
                          : "",
                )}
                data-slot="debit-cell"
            >
                {isDebitAmount && money(row.amount, row.currency)}
            </span>

            {/** Credit amount */}
            <span
                className={cn(
                    "col-span-1 col-start-3 row-start-1 hidden text-right font-flex font-medium group-data-[pending=false]/row:row-span-2 group-data-[transfer-direction=incoming]/row:row-start-1 group-data-[type=credit]/row:block xl:row-span-1 xl:text-left",
                    isZeroAmount
                        ? "text-kumo-subtle"
                        : !isDebitAmount
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "",
                )}
                data-slot="credit-cell"
            >
                {!isDebitAmount && money(row.amount, row.currency)}
            </span>

            {/** Review */}
            <span
                className="col-start-1 row-start-1 xl:row-span-1"
                data-slot="review-cell"
            >
                {categories ? (
                    <ReviewTransaction
                        categories={categories}
                        transaction={row}
                        triggerClassName="absolute inset-0 z-1 size-full opacity-0 max-xl:focus-visible:inset-auto max-xl:focus-visible:top-1/2 max-xl:focus-visible:right-3 max-xl:focus-visible:z-3 max-xl:focus-visible:size-10 max-xl:focus-visible:-translate-y-1/2 max-xl:focus-visible:bg-kumo-base focus-visible:opacity-100 xl:relative xl:inset-auto xl:size-10 xl:opacity-100"
                    />
                ) : (
                    <span
                        skullet-block=""
                        className="hidden size-8 rounded-lg xl:block"
                    />
                )}
            </span>
        </div>
    );
};
