"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconCash } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export function DividendDialog({ holding }: { holding: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record distribution"
            description={`${holding.symbol} · use the gross cash distribution before withholding, excluding franking credits.`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Record distribution for ${holding.symbol}`}
                    icon={<IconCash className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "investment.dividend",
                    holdingId: holding.id,
                    amount: fieldNumber(form, "amount"),
                    franking: fieldNumber(form, "franking"),
                    withheld: fieldNumber(form, "withheld"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <FormGrid>
                <MoneyField
                    currency={holding?.currency}
                    name="amount"
                    label="Gross distribution"
                    min="0.01"
                />
                <MoneyField
                    currency={holding?.currency}
                    name="withheld"
                    label="Tax withheld"
                    defaultValue={0}
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    currency={holding?.currency}
                    name="franking"
                    label="Franking credits"
                    defaultValue={0}
                />
                <Field
                    name="date"
                    label="Payment date"
                    type="date"
                    defaultValue={today()}
                    max={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}
