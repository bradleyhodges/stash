import type {
    Transaction,
    TransactionRule,
} from "@repo/shared/transactions/types";
import { matchesRuleConditions } from "./rule-conditions";

/** First matching rule wins; manual annotations always win over all rules. */
export function applyRules(
    transaction: Transaction,
    rules: TransactionRule[],
): Transaction {
    if (transaction.categorisedBy === "you") return transaction;
    const haystack = `${transaction.merchant} ${transaction.description}`;
    const rule = rules.find(
        (candidate) =>
            candidate.enabled &&
            matchesRuleConditions(haystack, candidate) &&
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
