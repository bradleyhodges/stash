"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPlus } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { SuperAccount, SuperContribution } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { AccountLabel } from "../shared/account-label";

export function ContributionDialog({ account }: { account: SuperAccount }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record contribution"
            description={<AccountLabel name={account.name} />}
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
            <SelectField name="type" label="Contribution type">
                <option value="employer">Employer</option>
                <option value="salary-sacrifice">Salary sacrifice</option>
                <option value="personal">Personal</option>
            </SelectField>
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
                    help="Enter tax deducted from this contribution. Your net contribution is the gross amount less this tax."
                    defaultValue={0}
                />
            </FormGrid>
            <Field
                name="date"
                label="Contribution date"
                type="date"
                defaultValue={today()}
                max={today()}
                required
            />
        </EntryDialog>
    );
}
