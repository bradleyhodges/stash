import type {
    Transaction,
    TransactionRule,
} from "@repo/shared/transactions/types";
import { matchesRuleConditions } from "./rule-conditions";

/** Applies the first enabled rule unless the user has already annotated the transaction. */
export const applyRules = (
    transaction: Transaction,
    rules: TransactionRule[],
): Transaction => {
    if (transaction.categorisedBy === "you") return transaction;

    // Directional rules require known amounts, while general rules match on text alone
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
};
