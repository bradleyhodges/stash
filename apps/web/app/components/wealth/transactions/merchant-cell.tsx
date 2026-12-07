"use client";

import { IconCornerDownRight } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { BankLogo } from "../shared/bank-logo";
import { Status } from "../shared/status";
import { transactionDescription } from "./description";
import { MerchantDialog } from "./merchant-dialog";
import { MerchantLogo } from "./merchant-logo";
import { TransactionTitle } from "./title";

/**
 * Shows a merchant detail action only when the record represents a merchant rather than a
 * transfer.
 *
 * @param props - The transaction represented in the cell.
 */
export const TransactionMerchantCell = ({
    transaction: row,
}: {
    transaction: Transaction;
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
            <div
                className="col-span-2 col-start-1 row-start-1 flex min-w-0 flex-col xl:col-span-1 xl:col-start-auto xl:row-start-auto"
                data-slot="merchant-cell"
            >
                <div className="flex max-w-sm items-center gap-1.5">
                    {row.transfer?.direction === "incoming" && (
                        <IconCornerDownRight
                            data-transfer-arrow
                            aria-hidden="true"
                            className="size-4 shrink-0 text-kumo-subtle"
                        />
                    )}

                    {row.transfer ? (
                        <BankLogo
                            src={row.accountLogo}
                            containerClassName="size-8 rounded-full"
                            className="size-6 rounded-full"
                            iconClassName="size-4"
                            data-slot="bank-logo"
                        />
                    ) : showMerchant ? (
                        <button
                            type="button"
                            onClick={showMerchant}
                            aria-label={`About ${row.merchant}`}
                            className="relative shrink-0 rounded-full before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                            <MerchantLogo
                                transaction={row}
                                data-slot="merchant-logo"
                            />
                        </button>
                    ) : (
                        <MerchantLogo
                            transaction={row}
                            data-slot="merchant-logo"
                        />
                    )}

                    <div
                        className="flex min-w-0 flex-col gap-0"
                        data-slot="merchant-content"
                    >
                        <div
                            className="flex h-5.5 flex-row items-center gap-0.5"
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
                                    className="truncate text-xs text-kumo-subtle"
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
