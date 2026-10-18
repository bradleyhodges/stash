"use client";
import { recordHref } from "@repo/database/records/links";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { NumberField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { HoldingSummary } from "./holding-summary";

export function PriceDialog({
    holding,
    ...control
}: { holding: Holding } & EntryDialogControl) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            url={recordHref("holding", holding.id)}
            returnUrl={"/investments#holdings"}
            {...control}
            title="Update holding price"
            description="Add a dated price to update this holding’s recorded value."
            successMessage="Holding price updated"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Update price for ${holding.symbol}`}
                    icon={<IconPencil className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "investment.price",
                    id: holding.id,
                    price: fieldNumber(form, "price"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <HoldingSummary holding={holding} />
            <FormSection title="Valuation">
                <FormGrid>
                    <NumberField
                        name="price"
                        label="Price per unit"
                        hint={`In ${holding.currency}`}
                        min="0"
                        decimals={8}
                        defaultValue={holding.currentPrice}
                        required
                    />
                    <Field
                        name="date"
                        label="Price date"
                        type="date"
                        defaultValue={today()}
                        max={today()}
                        required
                    />
                </FormGrid>
            </FormSection>
        </EntryDialog>
    );
}
