import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { md5 } from "js-md5";
import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { Status } from "../shared/status";
import { transactionDescription } from "./description";
import { MerchantLogo } from "./merchant-logo";
import { ReviewTransaction } from "./review-dialog";
import { TransactionTitle } from "./title";

export function TransactionRow({
    transaction: row,
    categories,
}: {
    transaction: Transaction;
    categories: TransactionCategory[];
}) {
    const id = md5(JSON.stringify([row.connectionId, row.accountId, row.id]));
    const description = transactionDescription(row.description);
    const isDebit = (row.amount ?? 0) < 0;
    const isZero = (row.amount ?? 0) === 0;
    return (
        <div
            id={`transaction-${id}`}
            className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-x-2 gap-y-1 border-b border-b-kumo-line/60 px-4 py-3 text-base text-body transition-colors last:border-0 target:bg-info-soft focus-within:bg-primary/5 hover:bg-primary/5 xl:gap-6 xl:py-1"
        >
            <span className="col-start-1 row-start-3 text-kumo-subtle text-xs xl:col-start-auto xl:row-start-auto xl:text-base">
                {row.status !== "pending"
                    ? dateLabel(row.date?.slice(0, 10))
                    : "—"}
            </span>
            <div className="col-span-2 col-start-1 row-start-1 flex min-w-0 flex-col xl:col-span-1 xl:col-start-auto xl:row-start-auto">
                <div className="flex max-w-sm items-center gap-1.5">
                    <MerchantLogo transaction={row} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-row items-center gap-0.5">
                            <TransactionTitle
                                transaction={row}
                                fallback={description}
                            />
                            {row.status !== "posted" && (
                                <Status tone="warning">
                                    {row.status?.replace(/\b\w/g, (char) =>
                                        char.toUpperCase(),
                                    )}
                                </Status>
                            )}
                        </div>
                        {(row.presentation || row.merchant) && (
                            <span
                                className="truncate text-kumo-subtle text-xs"
                                title={row.description}
                            >
                                {row.presentation
                                    ? row.description
                                    : description}
                            </span>
                        )}
                    </div>
                </div>
            </div>
            <span className="col-start-1 row-start-2 truncate text-kumo-subtle text-xs xl:col-start-auto xl:row-start-auto xl:text-base">
                {row.accountName}
            </span>
            <span className="col-start-1 row-start-4 xl:col-start-auto xl:row-start-auto">
                <Badge className="gap-1.5 bg-muted text-foreground">
                    {row.categoryColour && (
                        <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.categoryColour }}
                        />
                    )}
                    {row.isTransfer ? "Transfer" : row.category}
                </Badge>
            </span>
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
            <span className="col-start-3 row-span-4 row-start-1 xl:col-start-auto xl:row-span-1 xl:row-start-auto">
                <ReviewTransaction categories={categories} transaction={row} />
            </span>
        </div>
    );
}
