import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { md5 } from "js-md5";
import { addAlphaToHex } from "@/lib/addAlphaToHex";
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
            className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-4 py-1 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 xl:gap-6"
        >
            <span className="text-kumo-subtle">
                {row.status !== "pending"
                    ? dateLabel(row.date?.slice(0, 10))
                    : "—"}
            </span>
            <div className="space-1.5 flex min-w-0 flex-col">
                <div className="flex max-w-sm items-center gap-1.5 transition-all will-change-auto">
                    <MerchantLogo
                        transaction={row}
                        containerClassName="scale-70 group-hover:scale-100 transition-all origin-center will-change-transform"
                        className="origin-center transition-all"
                    />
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
                                className="h-0! origin-top-left scale-95 truncate text-kumo-subtle text-xs opacity-0 transition-all will-change-transform group-hover:mt-0 group-hover:h-4! group-hover:scale-100 group-hover:opacity-100"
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
            <span className="text-kumo-subtle">{row.accountName}</span>
            <span>
                <Badge
                    className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    style={{
                        backgroundColor: addAlphaToHex(
                            row.categoryColour ?? "#eff6ff",
                            0.1,
                        ),
                        color: row.categoryColour ?? "#eff6ff",
                    }}
                >
                    {row.isTransfer ? "Transfer" : row.category}
                </Badge>
            </span>
            <span
                className={cn(
                    "font-medium tabular-nums",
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
                    "font-medium tabular-nums",
                    isZero
                        ? "text-kumo-subtle"
                        : !isDebit
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "",
                )}
            >
                {!isDebit && money(row.amount, row.currency)}
            </span>
            <span>
                <ReviewTransaction categories={categories} transaction={row} />
            </span>
        </div>
    );
}
