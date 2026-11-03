import type { BillMatchingCommand } from "@repo/shared/budget-matching/schemas";
import type {
    BillMatchingRule,
    TransactionIdentity,
} from "@repo/shared/budget-matching/types";

/** Response links never become persisted transaction identity fields. */
export function transactionIdentityInput(identity: TransactionIdentity) {
    const { connectionId, accountId, transactionId } = identity;

    return { connectionId, accountId, transactionId };
}

/** Keep command validation strict when an existing read DTO is edited. */
export function billRuleInput(
    rule: BillMatchingRule,
): Extract<BillMatchingCommand, { action: "rule.save" }>["rule"] {
    return {
        id: rule.id,
        sourceKey: rule.sourceKey,
        name: rule.name,
        enabled: rule.enabled,
        currency: rule.currency,
        merchantId: rule.merchantId,
        merchantName: rule.merchantName,
        merchantNames: rule.merchantNames ?? [],
        amount: rule.amount,
        amountTolerance: rule.amountTolerance,
        intervalDays: rule.intervalDays,
        intervalToleranceDays: rule.intervalToleranceDays,
        descriptionKeywords: rule.descriptionKeywords,
        seedTransactions: rule.seedTransactions.map(transactionIdentityInput),
    };
}
