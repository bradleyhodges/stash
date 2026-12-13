import { recordHrefSchema } from "@repo/shared/records/schemas";
import Link from "next/link";
import type { JSX } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { AccountLabel } from "../../../shared/account-label";

export const TransactionTitle = ({
    transaction,
    fallback,
    onMerchantOpen,
}: {
    transaction: Pick<Transaction, "description" | "merchant" | "presentation">;
    fallback: string;
    onMerchantOpen?: () => void;
}): JSX.Element => {
    const destination = transaction.presentation?.link;
    const link = recordHrefSchema.safeParse(destination?.href).success
        ? destination
        : undefined;

    return (
        <span
            className="inline-flex h-[inherit] items-center gap-1 truncate font-medium text-ellipsis"
            title={transaction.description}
            data-slot="transaction-title"
        >
            {link ? (
                <>
                    {onMerchantOpen ? (
                        <button
                            type="button"
                            onClick={onMerchantOpen}
                            aria-label={`About ${transaction.merchant}`}
                            className="rounded-sm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                            {link.prefix}
                        </button>
                    ) : (
                        link.prefix
                    )}{" "}
                    <Link
                        href={link.href}
                        prefetch
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate rounded-sm leading-none font-medium underline decoration-current/30 underline-offset-2 hover:text-primary hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:hover:text-blue-300"
                    >
                        {link.type === "account" ? (
                            <AccountLabel
                                name={link.name}
                                logo={link.logo}
                                className="ml-1 gap-1"
                            />
                        ) : (
                            <span className="truncate">{link.name}</span>
                        )}
                    </Link>
                </>
            ) : onMerchantOpen ? (
                <button
                    type="button"
                    onClick={onMerchantOpen}
                    className="max-w-full truncate rounded-sm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                    {transaction.presentation?.label ||
                        transaction.merchant ||
                        fallback ||
                        "Transaction"}
                </button>
            ) : (
                <span className="truncate">
                    {transaction.presentation?.label ||
                        transaction.merchant ||
                        fallback ||
                        "Transaction"}
                </span>
            )}
        </span>
    );
};
