"use client";

import { Separator } from "@repo/design-system/components/separator";
import type { ReactElement } from "react";
import { useContext, useId, useState } from "react";
import type { Employment, PayFrequency } from "@/lib/income/types";
import { FormCurrency } from "../../wealth/forms/currency-context";
import { FormCheckbox } from "../../wealth/forms/form-checkbox";
import { FormGrid } from "../../wealth/forms/form-layout";
import { MoneyField, NumberField } from "../../wealth/forms/number-field";
import { ListSelectField } from "../../wealth/forms/select-field";
import { payFrequencies } from "../shared/pay-frequency";

/** Offer Australian assumptions only for AUD without erasing legacy saved details. */
export const TaxFields = ({
    employment,
}: {
    employment?: Employment;
}): ReactElement => {
    const currency = useContext(FormCurrency);
    if (currency === "AUD")
        return <AustralianTaxFields employment={employment} />;

    const saved = {
        superPercent: employment?.superPercent ?? "",
        claimTaxFreeThreshold: employment?.claimTaxFreeThreshold ? "on" : "",
        salarySacrificeEnabled:
            employment?.salarySacrificeAmount != null ? "on" : "",
        salarySacrificeAmount: employment?.salarySacrificeAmount ?? "",
        salarySacrificeFrequency: employment?.salarySacrificeFrequency ?? "",
        voluntarySuperEnabled:
            employment?.voluntarySuperAmount != null ? "on" : "",
        voluntarySuperAmount: employment?.voluntarySuperAmount ?? "",
    };

    return (
        <>
            <p className="text-sm text-kumo-subtle">
                Tax and superannuation settings currently support Australian
                employment in AUD. For {currency}, enter your actual take-home
                pay in the Pay tab. Any previously saved Australian details are
                retained.
            </p>

            {Object.entries(saved).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
            ))}
        </>
    );
};

/** Collect the existing Australian employment assumptions without estimating net pay. */
const AustralianTaxFields = ({
    employment,
}: {
    employment?: Employment;
}): ReactElement => {
    const id = useId();
    const [salarySacrifice, setSalarySacrifice] = useState(
        employment?.salarySacrificeAmount != null,
    );
    const [voluntarySuper, setVoluntarySuper] = useState(
        employment?.voluntarySuperAmount != null,
    );
    const [frequency, setFrequency] = useState<PayFrequency>(
        employment?.salarySacrificeFrequency ??
            employment?.payFrequency ??
            "2w",
    );

    return (
        <>
            <label
                htmlFor={`${id}-threshold`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <FormCheckbox
                    id={`${id}-threshold`}
                    name="claimTaxFreeThreshold"
                    label="Claim the tax-free threshold"
                    defaultChecked={employment?.claimTaxFreeThreshold ?? true}
                />
                Claim the tax-free threshold with this employer
            </label>

            <label
                htmlFor={`${id}-sacrifice`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <FormCheckbox
                    id={`${id}-sacrifice`}
                    name="salarySacrificeEnabled"
                    label="Salary sacrifice contributions"
                    checked={salarySacrifice}
                    onCheckedChange={setSalarySacrifice}
                />
                I make salary sacrifice superannuation contributions
            </label>

            <label
                htmlFor={`${id}-voluntary`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <FormCheckbox
                    id={`${id}-voluntary`}
                    name="voluntarySuperEnabled"
                    label="Voluntary super contributions"
                    checked={voluntarySuper}
                    onCheckedChange={setVoluntarySuper}
                />
                I make additional voluntary superannuation contributions through
                this employer
            </label>

            <Separator />

            <NumberField
                name="superPercent"
                label="Employer super contributions"
                suffix="%"
                min="0"
                max="100"
                defaultValue={employment?.superPercent ?? "12.0"}
                forcedPrecision={1}
                className="max-w-20 pr-8 normal-nums"
                topLevelClassName="relative max-w-20"
            />

            <FormGrid>
                {salarySacrifice && (
                    <MoneyField
                        name="salarySacrificeAmount"
                        label="Salary sacrifice super amount"
                        defaultValue={employment?.salarySacrificeAmount ?? ""}
                        min={0.01}
                        required
                        forcedPrecision={2}
                        className="normal-nums"
                    >
                        <ListSelectField
                            name="salarySacrificeFrequency"
                            label="Contribution frequency"
                            showLabel={false}
                            value={frequency}
                            items={Object.entries(payFrequencies).map(
                                ([value, label]) => ({ label, value }),
                            )}
                            onValueChange={(value) =>
                                setFrequency(value as PayFrequency)
                            }
                            required
                            className="w-fit rounded-s-none text-muted-foreground shadow-none hover:text-foreground"
                        />
                    </MoneyField>
                )}

                {voluntarySuper && (
                    <MoneyField
                        name="voluntarySuperAmount"
                        label="Annual voluntary super contributions"
                        defaultValue={employment?.voluntarySuperAmount ?? ""}
                        min={0.01}
                        required
                        forcedPrecision={2}
                        className="normal-nums"
                    />
                )}
            </FormGrid>
        </>
    );
};
