"use client";

import type { Transaction } from "@/lib/transactions/types";
import { useBillMatchingRules } from "@/lib/wealth/bill-matching";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";

import { BillRuleDialog } from "./rule-dialog";

export function TransactionBillLink({
    transaction,
}: {
    transaction: Transaction;
}) {
    const plan = useBudgetPlan();
    const rules = useBillMatchingRules();
    if (!plan.data || !rules.data)
        return (
            <p className="text-xs text-kumo-subtle">
                {plan.error || rules.error
                    ? "Bill matching could not be loaded. Reopen this transaction to try again."
                    : "Loading budget items…"}
            </p>
        );
    const sources = plan.data.entries
        .filter(
            (entry) =>
                entry.direction === "expense" &&
                entry.currency === transaction.currency &&
                !rules.data.rules.some((rule) => rule.sourceKey === entry.id),
        )
        .map((entry) => ({
            id: entry.id,
            name: entry.name,
            currency: entry.currency,
            merchant: entry.merchant,
            amount: entry.amount,
        }));
    if (!sources.length) return null;

    return (
        <BillRuleDialog
            sources={sources}
            initialTransactions={[transaction]}
            trigger={
                <button
                    type="button"
                    className="min-h-11 rounded text-left text-sm text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
                >
                    Match future payments to a budget item
                </button>
            }
        />
    );
}
