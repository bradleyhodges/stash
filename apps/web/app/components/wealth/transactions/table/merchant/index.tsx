"use client";

import { IconCornerDownRight } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { BankLogo } from "@/app/components/wealth/shared/bank-logo";
import { Status } from "@/app/components/wealth/shared/status";
import type { Transaction } from "@/lib/transactions/types";
import { MerchantDialog } from "./dialog";
import { MerchantLogo } from "./logo";
import { TransactionTitle } from "./title";

/**
 * Shows a merchant detail action only when the record represents a merchant rather than a
 * transfer.
 *
 * @param props - The transaction represented in the cell.
 */
export const TransactionMerchantCell = ({
    transaction: row,
    className,
}: {
    transaction: Transaction;
    className?: string;
}): JSX.Element => {
    const description = transactionDescription(row.description);
    const [merchantOpen, setMerchantOpen] = useState(false);
    const showMerchant =
        row.merchantDetails &&
        !row.transfer &&
        row.presentation?.kind !== "transfer"
            ? () => setMerchantOpen(true)
            : undefined;

    return (
        <>
            <div className={className} data-slot="merchant-cell">
                <div className="flex max-w-sm items-center gap-2.5 lg:gap-1.5">
                    {/** Merchant/bank logo */}
                    {
                        /* Transfers between accounts occupy two rows in the table (one for the receiving account 
                           and one for the sending account) */
                        row.transfer ? (
                            <>
                                {row.transfer?.direction === "incoming" && (
                                    <IconCornerDownRight
                                        data-transfer-arrow
                                        aria-hidden="true"
                                        className="size-4 shrink-0 text-kumo-subtle"
                                    />
                                )}

                                <BankLogo
                                    src={row.accountLogo}
                                    containerClassName="size-8 rounded-full"
                                    className="size-6.5 rounded-full lg:size-6"
                                    iconClassName="size-4"
                                    data-slot="bank-logo"
                                />
                            </>
                        ) : /* The merchant logo for non-transfer transactions are handled here */ showMerchant ? (
                            <button
                                type="button"
                                onClick={showMerchant}
                                aria-label={`About ${row.merchant}`}
                                className="relative shrink-0 rounded-full before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                                <MerchantLogo
                                    transaction={row}
                                    data-slot="merchant-logo"
                                    containerClassName="size-8 rounded-full"
                                    className="size-6.5 rounded-full lg:size-6"
                                />
                            </button>
                        ) : (
                            <MerchantLogo
                                transaction={row}
                                data-slot="merchant-logo"
                                containerClassName="size-8 rounded-full"
                                className="size-6.5 rounded-full lg:size-6"
                            />
                        )
                    }

                    {/** Merchant/bank name and transaction description */}
                    <div
                        className="flex min-w-0 flex-col gap-0"
                        data-slot="merchant-content"
                    >
                        <div
                            className="flex h-4 flex-row items-center gap-1.5 lg:h-5.5"
                            data-slot="merchant-title"
                        >
                            <TransactionTitle
                                transaction={row}
                                fallback={description}
                                onMerchantOpen={showMerchant}
                            />

                            {row.status !== "posted" && (
                                <Status tone="warning">
                                    {row.status.replace(/\b\w/g, (char) =>
                                        char.toUpperCase(),
                                    )}
                                </Status>
                            )}
                        </div>

                        {(row.presentation || row.merchant) &&
                            (
                                row.presentation?.label ?? row.description
                            )?.replace("Pending - ", "") !== row.merchant && (
                                <span
                                    className="truncate text-xxs text-kumo-subtle lg:text-xs"
                                    title={row.description}
                                    data-slot="merchant-description"
                                >
                                    {row.presentation
                                        ? row.description
                                        : description}
                                </span>
                            )}
                    </div>
                </div>
            </div>

            {merchantOpen && (
                <MerchantDialog
                    transaction={row}
                    onClose={() => setMerchantOpen(false)}
                />
            )}
        </>
    );
};

export const transactionDescription = (description: string): string =>
    description
        .replace(/^- pending - /gi, "")
        .replace(/^- pending /gi, "")
        .replace(/^pending - /gi, "")
        .replace(/^-pending- /gi, "")
        .replace(/^-pending /gi, "")
        .replace(/^pending- /gi, "")
        .replace(/^(pending) /gi, "")
        .replace(/^pending /gi, "")
        .replace(/^- /gi, "")
        .replace(/ -$/gi, "")
        .replace(/ +/gi, " ")
        .trim();
