import type { Transaction, TransactionRule } from "./types";

/** First matching rule wins; manual annotations always win over all rules. */
export function applyRules(
    transaction: Transaction,
    rules: TransactionRule[],
): Transaction {
    if (transaction.categorisedBy === "you") return transaction;
    const haystack =
        `${transaction.merchant} ${transaction.description}`.toLocaleLowerCase(
            "en-AU",
        );
    const rule = rules.find(
        (candidate) =>
            candidate.enabled &&
            haystack.includes(candidate.pattern.toLocaleLowerCase("en-AU")) &&
            (candidate.direction === "any" ||
                (transaction.amount !== null &&
                    (candidate.direction === "income"
                        ? transaction.amount > 0
                        : transaction.amount < 0))),
    );
    return rule
        ? {
              ...transaction,
              category: rule.category,
              isTransfer: rule.isTransfer,
              categorisedBy: "rule",
          }
        : transaction;
}
