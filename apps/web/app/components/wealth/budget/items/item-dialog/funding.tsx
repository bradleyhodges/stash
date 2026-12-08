import type { JSX } from "react";
import { AccountSelectField } from "../../../forms/account-select-field";
import { FormGrid } from "../../../forms/form-layout";
import { ListSelectField } from "../../../forms/select-field";
import { TextLink } from "../../../shared/text-link";

import type { BudgetItemFieldContext } from "./fields";

/** Offers funding accounts and income sources that are compatible with the item's currency. */
export const BudgetFundingFields = ({
    item,
    entry,
    plan,
    currency,
    sourceAccount,
    update,
}: Pick<
    BudgetItemFieldContext,
    "item" | "entry" | "plan" | "currency" | "sourceAccount" | "update"
>): JSX.Element => (
    <>
        {" "}
        <FormGrid>
            {sourceAccount ? (
                <p className="text-sm text-kumo-subtle">
                    Choose the receiving account in{" "}
                    <TextLink href={entry?.href ?? "/income"}>Income</TextLink>.
                </p>
            ) : (
                <AccountSelectField
                    accounts={plan.accounts}
                    name="accountId"
                    label="Pay from account"
                    help={`This is the account that ${entry ? "you use to pay for this item" : "you'll be paying from"}. This includes any cards attached to the account. This is for planning only and no money will be transferred by Stash.`}
                    value={item.accountId}
                    items={[
                        {
                            value: null,
                            label: "Not assigned",
                        },
                        ...plan.accounts
                            .filter((account) => account.currency === currency)
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map((account) => ({
                                value: account.id,
                                label: account.name,
                            })),
                    ]}
                    onValueChange={(value) =>
                        update({ accountId: value || null })
                    }
                />
            )}

            {(item.budget?.direction ?? entry?.direction) === "expense" && (
                <ListSelectField
                    name="fundingSourceKey"
                    label="Funded by"
                    value={item.fundingSourceKey}
                    items={[
                        {
                            value: null,
                            label: "Share across all income",
                        },
                        ...plan.entries
                            .filter(
                                (row) =>
                                    row.active &&
                                    row.direction === "income" &&
                                    row.currency === currency,
                            )
                            .map((row) => ({
                                value: row.id,
                                label: row.name,
                            })),
                    ]}
                    onValueChange={(value) =>
                        update({ fundingSourceKey: value })
                    }
                />
            )}
        </FormGrid>
    </>
);
