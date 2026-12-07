"use client";

import { Button } from "@repo/design-system/components/button";
import { IconTrendingUp } from "@tabler/icons-react";
import type { JSX, ReactElement } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Asset } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { usesMetalPrice } from "./metal-value";

export const ValueDialog = ({
    asset,
    trigger,
    ...dialogControl
}: {
    asset: Asset;
    trigger?: ReactElement;
} & EntryDialogControl): JSX.Element | null => {
    const save = useWealthCommand();
    if (usesMetalPrice(asset)) return null;

    return (
        <EntryDialog
            {...dialogControl}
            title="Record a valuation"
            description={asset.name}
            trigger={
                trigger ?? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Update value for ${asset.name}`}
                        icon={<IconTrendingUp className="size-4" />}
                    />
                )
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "asset.value",
                    id: asset.id,
                    kind: asset.kind,
                    value: fieldNumber(form, "value"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <FormGrid>
                <MoneyField
                    name="value"
                    label={`Current value (${asset.currency})`}
                    currency={asset.currency}
                    defaultValue={asset.currentValue}
                />

                <Field
                    name="date"
                    label="Valuation date"
                    type="date"
                    max={today()}
                    defaultValue={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
};
