import Link from "next/link";
import type { Transaction } from "@/lib/transactions/types";
import { AccountLabel } from "../shared/account-label";

/** Keep the bank's exact description available while linking the named source. */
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
        <span className="truncate font-medium" title={transaction.description}>
            {link ? (
                <>
                    {onMerchantOpen ? (
                        <button
                            type="button"
                            onClick={onMerchantOpen}
                            aria-label={`About ${transaction.merchant}`}
                            className="rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
                        >
                            {link.prefix}
                        </button>
                    ) : (
                        link.prefix
                    )}{" "}
                    <Link
                        href={link.href}
                        prefetch={false}
                        className="rounded-sm underline decoration-current/30 underline-offset-2 hover:text-primary hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 dark:hover:text-blue-300"
                    >
                        {link.type === "account" ? (
                            <AccountLabel name={link.name} logo={link.logo} />
                        ) : (
                            link.name
                        )}
                    </Link>
                </>
            ) : onMerchantOpen ? (
                <button
                    type="button"
                    onClick={onMerchantOpen}
                    className="max-w-full truncate rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                    {transaction.presentation?.label ||
                        transaction.merchant ||
                        fallback ||
                        "Transaction"}
                </button>
            ) : (
                transaction.presentation?.label ||
                transaction.merchant ||
                fallback ||
                "Transaction"
            )}
        </span>
    );
}
