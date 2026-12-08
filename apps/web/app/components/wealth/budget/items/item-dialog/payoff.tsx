import type { JSX } from "react";
import { TextLink } from "../../../shared/text-link";
import { ViewTabsPanel } from "../../../shared/view-tabs";
import type { BudgetItemFieldContext } from "./fields";
import { BudgetPayoffTab } from "./payoff-calculator";

/** Connects an eligible loan's payoff preview to the budget item's draft amount. */
export const BudgetPayoffPanel = ({
    item,
    entry,
    plan,
    currency,
    editor,
    eligibleForAcceleratedPayoff,
    update,
}: Pick<
    BudgetItemFieldContext,
    | "item"
    | "entry"
    | "plan"
    | "currency"
    | "editor"
    | "eligibleForAcceleratedPayoff"
    | "update"
>): JSX.Element => (
    <>
        {" "}
        {eligibleForAcceleratedPayoff && (
            <ViewTabsPanel
                key="payoff"
                value="payoff"
                className="space-y-5"
                noWorkspaceStyles
            >
                {entry?.loan && entry.amount === null ? (
                    <p className="text-sm text-kumo-subtle">
                        Set the scheduled repayment and cadence in{" "}
                        <TextLink href={entry.href}>Liabilities</TextLink>{" "}
                        before adding an extra payment.
                    </p>
                ) : entry?.loan ? (
                    <BudgetPayoffTab
                        loan={entry.loan}
                        asOf={plan.asOf}
                        currency={currency}
                        savedExtra={
                            editor.draft?.base.entries.find(
                                (row) => row.id === entry.id,
                            )?.extraMonthlyPayment ??
                            entry.extraMonthlyPayment ??
                            0
                        }
                        extra={item.extraMonthlyPayment ?? 0}
                        onChange={(extraMonthlyPayment) =>
                            update({ extraMonthlyPayment })
                        }
                    />
                ) : undefined}
            </ViewTabsPanel>
        )}
    </>
);
