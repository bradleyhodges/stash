"use client";

import type { JSX } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { SelectField } from "../../forms/select-field";

/**
 * Offers expense budget records that can be assigned to the transaction in its currency.
 *
 * @param props - The transaction, selected budget item and update callback.
 */
export const BudgetItemField = ({
    transaction,
    value,
    onChange,
}: {
    transaction: Transaction;
    value: string;
    onChange: (value: string) => void;
}): JSX.Element => {
    const plan = useBudgetPlan();
    if (!plan.data)
        return (
            <p
                role={plan.error ? "alert" : "status"}
                className="text-sm text-muted-foreground"
            >
                {plan.error ? (
                    <>
                        Budget items could not be loaded.{" "}
                        <button
                            type="button"
                            className="rounded underline focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={() => void plan.refetch()}
                        >
                            Try again
                        </button>
                    </>
                ) : (
                    "Loading budget items…"
                )}
            </p>
        );
    const entries = plan.data.entries.filter(
        (entry) =>
            entry.id.startsWith("budget:") &&
            entry.direction === "expense" &&
            entry.currency === transaction.currency,
    );
    const items = entries.map((entry) => ({
        value: entry.id.slice("budget:".length),
        label: entry.name,
    }));

    return (
        <SelectField
            label="Budget item for this transaction"
            name="budgetItemId"
            value={value}
            onValueChange={(next) => onChange(next ?? "")}
            hint={
                items.length
                    ? "Applies only to this payment. Your category and matching rules stay as they are."
                    : "Add an expense item in Budget to attribute a payment to it."
            }
            items={[
                { value: null, label: "Use automatic matching" },
                ...items,
                ...(value && !items.some((item) => item.value === value)
                    ? [
                          {
                              value,
                              label: "Previously selected item (unavailable)",
                              disabled: true,
                          },
                      ]
                    : []),
            ]}
        />
    );
};
