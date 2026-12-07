"use client";

import { Button } from "@repo/design-system/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconPencil, IconPigMoney, IconPlus } from "@tabler/icons-react";
import type { JSX } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { SuperAccount } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export const SuperDialog = ({
    account,
    ...control
}: { account?: SuperAccount } & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            url={recordHref("super", account?.id ?? "new")}
            returnUrl={"/super"}
            {...control}
            title={
                <span className="flex items-center gap-2">
                    <IconPigMoney
                        aria-hidden="true"
                        className="size-5 shrink-0 text-kumo-subtle"
                    />

                    <span className="truncate">
                        {account ? `Edit ${account.name}` : "Add super account"}
                    </span>
                </span>
            }
            successMessage="Super account saved"
            trigger={
                account ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Update ${account.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : (
                    <Button
                        variant="primary"
                        icon={<IconPlus className="size-4" />}
                    >
                        Add super account
                    </Button>
                )
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),
                    balance: fieldNumber(form, "balance"),
                    balanceDate: fieldText(form, "balanceDate"),
                    currency: fieldText(form, "currency"),
                };

                return save(
                    account
                        ? {
                              action: "super.update",
                              id: account.id,
                              account: input,
                              requestId,
                          }
                        : { action: "super.create", account: input, requestId },
                );
            }}
        >
            <FormSection title="Account details">
                <Field
                    name="name"
                    label="Fund or account name"
                    maxLength={160}
                    defaultValue={account?.name}
                    required
                />

                <CurrencyField value={account?.currency} />
            </FormSection>

            <FormSection
                title="Statement balance"
                description="Use the closing balance from your fund, including returns, fees and insurance."
            >
                <FormGrid>
                    <MoneyField
                        name="balance"
                        label="Balance"
                        defaultValue={account?.balance}
                    />

                    <Field
                        name="balanceDate"
                        label="Balance date"
                        type="date"
                        defaultValue={account?.balanceDate ?? today()}
                        max={today()}
                        required
                    />
                </FormGrid>
            </FormSection>
        </EntryDialog>
    );
};
