import type { BillMatchingCommand } from "@repo/shared/budget-matching/schemas";
import type {
    BillMatchingRule,
    TransactionIdentity,
} from "@repo/shared/budget-matching/types";

/** Response links never become persisted transaction identity fields. */
export const transactionIdentityInput = (
    identity: TransactionIdentity,
): Pick<
    TransactionIdentity,
    "connectionId" | "accountId" | "transactionId"
> => {
    const { connectionId, accountId, transactionId } = identity;

    return { connectionId, accountId, transactionId };
};

/** Keep command validation strict when an existing read DTO is edited. */
export const billRuleInput = (
    rule: BillMatchingRule,
): Extract<BillMatchingCommand, { action: "rule.save" }>["rule"] => ({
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
    ...(rule.transfersOnly !== undefined && {
        transfersOnly: rule.transfersOnly,
    }),
    ...(rule.fromAccountIds && { fromAccountIds: rule.fromAccountIds }),
    ...(rule.toAccountIds && { toAccountIds: rule.toAccountIds }),
    seedTransactions: rule.seedTransactions.map(transactionIdentityInput),
});
