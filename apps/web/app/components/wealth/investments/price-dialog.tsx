"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { NumberField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export function PriceDialog({ holding }: { holding: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Update holding price"
            description={`Record a price for ${holding.symbol} in ${holding.currency}.`}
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
            <FormGrid>
                <NumberField
                    name="price"
                    label="Price per unit"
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
        </EntryDialog>
    );
}
