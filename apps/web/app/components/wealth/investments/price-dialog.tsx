"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";

import { useWealthCommand } from "@/lib/wealth/client";
import { dateLabel } from "@/lib/wealth/format";
import type { Holding } from "@/lib/wealth/types";

import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { NumberField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { HoldingSummary } from "./holding-summary";

/** Preserve manual pricing unless the owner explicitly saves a supported Pro source choice. */
export const PriceDialog = ({
    holding,
    ...control
}: { holding: Holding } & EntryDialogControl): React.JSX.Element => {
    const save = useWealthCommand();
    const supportsPro =
        holding.type === "crypto" && ["BTC", "ETH"].includes(holding.symbol);
    const defaultSource =
        supportsPro && holding.priceSource === "stash_pro"
            ? "stash_pro"
            : "manual";
    const [source, setSource] = useState<"manual" | "stash_pro">(defaultSource);
    const usesPro = supportsPro && source === "stash_pro";

    return (
        <EntryDialog
            url={recordHref("holding", holding.id)}
            returnUrl={"/investments#holdings"}
            {...control}
            title="Update holding price"
            description="Choose how this holding’s recorded price is updated."
            successMessage="Holding price updated"
            onOpen={() => setSource(defaultSource)}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Update price for ${holding.symbol}`}
                    icon={<IconPencil className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                usesPro
                    ? save({
                          action: "investment.pricing",
                          id: holding.id,
                          source: "stash_pro",
                          requestId,
                      })
                    : save({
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
                {supportsPro && (
                    <SelectField
                        name="source"
                        label="Price source"
                        value={source}
                        onValueChange={(value) =>
                            setSource(
                                value === "stash_pro" ? "stash_pro" : "manual",
                            )
                        }
                        items={[
                            { value: "manual", label: "Enter a price" },
                            { value: "stash_pro", label: "Stash Pro" },
                        ]}
                        hint="Pro requires an activated instance. Prices refresh hourly when available."
                    />
                )}
                {usesPro ? (
                    <p className="text-sm text-kumo-subtle">
                        {holding.priceObservedAt
                            ? `Latest Pro observation: ${dateLabel(holding.priceDate)}.`
                            : "Pro price unavailable. Keeping the recorded price until a valid quote is available."}
                        {holding.priceFxDate
                            ? ` Currency rate from ${dateLabel(holding.priceFxDate)}.`
                            : ""}
                    </p>
                ) : (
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
                )}
            </FormSection>
        </EntryDialog>
    );
};
