import {
    IconArrowNarrowLeftDashed,
    IconArrowNarrowRightDashed,
} from "@tabler/icons-react";
import type { JSX } from "react";
import type { Frequency } from "@/lib/wealth/types";
import { Field } from "../../../forms/field";
import { FormGrid } from "../../../forms/form-layout";
import { MoneyField } from "../../../forms/number-field";
import { FREQUENCIES } from "../../../forms/recurring-amount";
import { ListSelectField } from "../../../forms/select-field";
import { TextLink } from "../../../shared/text-link";

import type { BudgetItemFieldContext } from "./fields";

/** Edits the amount, recurrence and dates used to schedule the budget payment. */
export const BudgetPaymentFields = ({
    item,
    entry,
    currency,
    amountVersion,
    initialAmount,
    updateBudget,
    update,
    existingRule,
    setLocalRule,
}: Pick<
    BudgetItemFieldContext,
    | "item"
    | "entry"
    | "currency"
    | "amountVersion"
    | "initialAmount"
    | "updateBudget"
    | "update"
    | "existingRule"
    | "setLocalRule"
>): JSX.Element => (
    <>
        {" "}
        {item.budget ? (
            <>
                <Field
                    name="name"
                    label="Item name"
                    placeholders={[
                        "eg. Rent",
                        "eg. Groceries",
                        "eg. Cat food",
                        "eg. McDonnell Douglas AV-8B Harrier II fighter jet",
                        "eg. Car insurance",
                        "eg. Phone bill",
                        "eg. Fuel",
                    ]}
                    maxLength={160}
                    required
                    value={item.budget.name}
                    onChange={(event) =>
                        updateBudget({
                            name: event.target.value,
                        })
                    }
                />

                <FormGrid>
                    <MoneyField
                        key={amountVersion}
                        name="amount"
                        label="Budgeted amount"
                        currency={currency}
                        defaultValue={initialAmount}
                        max={1_000_000_000}
                        forcedPrecision={2}
                        onInput={(event) => {
                            const amount = Number(
                                event.currentTarget.value.replaceAll(",", ""),
                            );
                            if (Number.isFinite(amount))
                                updateBudget({
                                    amount,
                                });
                        }}
                    />

                    <ListSelectField
                        name="frequency"
                        label="Cadence"
                        value={item.budget.frequency}
                        items={FREQUENCIES}
                        onValueChange={(value) =>
                            updateBudget({
                                frequency: value as Frequency,
                            })
                        }
                    />
                </FormGrid>

                <FormGrid>
                    <ListSelectField
                        name="direction"
                        label="Type"
                        value={item.budget.direction}
                        items={[
                            {
                                value: "expense",
                                label: "Expense",
                                icon: (
                                    <IconArrowNarrowLeftDashed
                                        className="text-amber-700"
                                        stroke={2}
                                    />
                                ),
                            },
                            {
                                value: "income",
                                label: "Other income",
                                disabled: Boolean(existingRule),
                                icon: (
                                    <IconArrowNarrowRightDashed
                                        className="text-emerald-700"
                                        stroke={2}
                                    />
                                ),
                            },
                        ]}
                        hint={
                            existingRule
                                ? "Remove bill matching in Transaction rules before changing this to income."
                                : undefined
                        }
                        onValueChange={(value) => {
                            if (value === "income") {
                                update({
                                    fundingSourceKey: null,
                                });
                                setLocalRule(null);
                            }
                            updateBudget({
                                direction:
                                    value === "income" ? "income" : "expense",
                            });
                        }}
                    />

                    <Field
                        name="nextDue"
                        label="Next due date"
                        type="date"
                        required
                        value={item.budget.nextDue}
                        onValueChange={(nextDue) => updateBudget({ nextDue })}
                    />
                </FormGrid>

                <Field
                    name="additionalDates"
                    label="Additional payment dates"
                    help="Separate dates with commas, using YYYY-MM-DD. Up to 100 dates."
                    defaultValue={item.budget.additionalDates?.join(", ")}
                    onValueChange={(value) =>
                        updateBudget({
                            additionalDates: value
                                .split(/[\s,]+/)
                                .filter(Boolean),
                        })
                    }
                />

                <Field
                    name="excludedDates"
                    label="Skipped payment dates"
                    help="Skipped dates take precedence over additional dates."
                    defaultValue={item.budget.excludedDates?.join(", ")}
                    onValueChange={(value) =>
                        updateBudget({
                            excludedDates: value
                                .split(/[\s,]+/)
                                .filter(Boolean),
                        })
                    }
                />
            </>
        ) : (
            <p className="text-sm text-kumo-subtle">
                The amount and cadence come from{" "}
                <TextLink href={entry?.href ?? "/budget"}>
                    {entry?.source === "liability" ? "Liabilities" : "Income"}
                </TextLink>
                .{" "}
                {entry?.loan
                    ? "Add an extra monthly payment in Accelerated payoff."
                    : "You can organise this item here."}
            </p>
        )}
    </>
);
