import type {
    Transaction,
    TransactionCategory,
    TransactionRule,
} from "./types";

/** Resolve old casing without adding custom values to the shared category list. */
export function categoryValue(
    categories: TransactionCategory[],
    value: string,
) {
    return (
        categories.find((category) => category.name === value)?.name ??
        categories.find(
            (category) =>
                category.name.trim().toLocaleLowerCase("en-AU") ===
                value.trim().toLocaleLowerCase("en-AU"),
        )?.name ??
        ""
    );
}

/** Start with the recognised merchant; retain the descriptor when no merchant is known. */
export function transactionRuleDraft(
    transaction: Pick<
        Transaction,
        "merchant" | "description" | "amount" | "category" | "isTransfer"
    >,
): Omit<TransactionRule, "id"> {
    const phrase =
        transaction.merchant.trim() || transaction.description.trim();

    return {
        name: `${phrase || "Transaction"} payments`.slice(0, 120),
        pattern: phrase.slice(0, 160),
        category: transaction.category,
        direction:
            transaction.amount === null || transaction.amount === 0
                ? "any"
                : transaction.amount < 0
                  ? "expense"
                  : "income",
        isTransfer: transaction.isTransfer,
        enabled: true,
    };
}
