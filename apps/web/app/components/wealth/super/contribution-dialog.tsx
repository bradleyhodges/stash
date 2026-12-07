"use client";

import { Button } from "@repo/design-system/components/button";
import { IconPlus } from "@tabler/icons-react";
import type { JSX } from "react";
import { parseMoney } from "@/lib/maskito";
import { useWealthCommand } from "@/lib/wealth/client";
import type { SuperAccount, SuperContribution } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { AccountLabel } from "../shared/account-label";

export const ContributionDialog = ({
    account,
    ...control
}: { account: SuperAccount } & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            {...control}
            title="Record contribution"
            description="Record a contribution received by your super fund."
            submitLabel="Record contribution"
            successMessage="Contribution recorded"
            validate={(form): Record<string, string> =>
                parseMoney(fieldText(form, "tax")) >
                parseMoney(fieldText(form, "amount"))
                    ? { tax: "Tax cannot exceed the contribution" }
                    : {}
            }
            trigger={
                <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconPlus className="size-4" />}
                >
                    Contribution
                </Button>
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "super.contribution",
                    accountId: account.id,
                    type: fieldText(form, "type") as SuperContribution["type"],
                    amount: fieldNumber(form, "amount"),
                    tax: fieldNumber(form, "tax"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <div className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-4 py-3">
                <p className="text-sm font-medium">
                    <AccountLabel name={account.name} />
                </p>

                <p className="mt-1 text-xs text-kumo-subtle">
                    {account.currency} · Contribution history does not change
                    your statement balance.
                </p>
            </div>

            <FormSection title="Contribution details">
                <FormGrid>
                    <SelectField
                        name="type"
                        label="Contribution type"
                        defaultValue="employer"
                        required
                    >
                        <option value="employer">Employer</option>

                        <option value="salary-sacrifice">
                            Salary sacrifice
                        </option>

                        <option value="personal">Personal</option>
                    </SelectField>

                    <Field
                        name="date"
                        label="Contribution date"
                        type="date"
                        defaultValue={today()}
                        max={today()}
                        required
                    />
                </FormGrid>
            </FormSection>

            <FormSection title="Amount & tax">
                <FormGrid>
                    <MoneyField
                        currency={account.currency}
                        name="amount"
                        label="Gross contribution"
                        min="0.01"
                    />

                    <MoneyField
                        currency={account.currency}
                        name="tax"
                        label="Contributions tax"
                        min="0"
                        help="Enter the tax deducted by your fund. Leave zero when no tax was deducted."
                        defaultValue={0}
                    />
                </FormGrid>
            </FormSection>
        </EntryDialog>
    );
};
