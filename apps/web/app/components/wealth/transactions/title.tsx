import Link from "next/link";
import type { Transaction } from "@/lib/transactions/types";
import { AccountLabel } from "../shared/account-label";

export function TransactionTitle({
    transaction,
    fallback,
    onMerchantOpen,
}: {
    transaction: Pick<Transaction, "description" | "merchant" | "presentation">;
    fallback: string;
    onMerchantOpen?: () => void;
}) {
    const link = transaction.presentation?.link;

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
                            className="focus-visible:outline-ring rounded-sm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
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
                        className="hover:text-primary focus-visible:outline-ring truncate rounded-sm leading-none font-medium underline decoration-current/30 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:text-blue-300"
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
                    className="focus-visible:outline-ring max-w-full truncate rounded-sm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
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
}
