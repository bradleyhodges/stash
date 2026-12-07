"use client";

import { Button } from "@repo/design-system/components/button";
import { IconCash } from "@tabler/icons-react";
import type { JSX } from "react";
import { parseMoney } from "@/lib/maskito";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { HoldingSummary } from "./holding-summary";

export const DividendDialog = ({
    holding,
    ...control
}: { holding: Holding } & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            {...control}
            title="Record distribution"
            description="Record the payment and tax details from your distribution statement."
            successMessage="Distribution recorded"
            submitLabel="Record distribution"
            validate={(form): Record<string, string> =>
                parseMoney(fieldText(form, "withheld")) >
                parseMoney(fieldText(form, "amount"))
                    ? {
                          withheld:
                              "Withholding cannot exceed the cash distribution",
                      }
                    : {}
            }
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
            <HoldingSummary holding={holding} />

            <FormSection title="Payment">
                <FormGrid>
                    <MoneyField
                        currency={holding?.currency}
                        name="amount"
                        label="Gross distribution"
                        min="0.01"
                        help="The cash distribution before withholding, excluding franking credits."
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
            </FormSection>

            <FormSection title="Tax details">
                <FormGrid>
                    <MoneyField
                        currency={holding?.currency}
                        name="withheld"
                        label="Tax withheld"
                        min="0"
                        defaultValue={0}
                    />

                    <MoneyField
                        currency={holding?.currency}
                        name="franking"
                        label="Franking credits"
                        min="0"
                        defaultValue={0}
                    />
                </FormGrid>
            </FormSection>
        </EntryDialog>
    );
};
