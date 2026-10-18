"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Separator } from "@repo/design-system/components/separator";
import { useId, useState } from "react";
import type { Employment, PayFrequency } from "@/lib/income/types";
import { FormGrid } from "../../wealth/forms/form-layout";
import { NumberField } from "../../wealth/forms/number-field";
import { ListSelectField } from "../../wealth/forms/select-field";
import { payFrequencies } from "../shared/pay-frequency";

export function TaxFields({ employment }: { employment?: Employment }) {
    const tftCheckboxId = useId();
    const sssCheckboxId = useId();
    const vscCheckboxId = useId();
    const [superSalarySacrafice, setSuperSalarySacrafice] =
        useState<boolean>(false);
    const [superSalarySacraficeAmount, setSuperSalarySacraficeAmount] =
        useState<number | null>(null);
    const [superSalarySacraficeUnit, setSuperSalarySacraficeUnit] =
        useState<PayFrequency | null>("2w");
    const [
        additionalVoluntarySuperannuation,
        setAdditionalVoluntarySuperannuation,
    ] = useState<boolean>(false);
    const [
        additionalVoluntarySuperannuationAmount,
        setAdditionalVoluntarySuperannuationAmount,
    ] = useState<number | null>(null);

    return (
        <>
            <label
                htmlFor={`${tftCheckboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${tftCheckboxId}-1`}
                    name="claimTaxFreeThreshold"
                    defaultChecked={employment?.claimTaxFreeThreshold ?? true}
                />
                Claim the tax-free threshold with this employer
            </label>

            <label
                htmlFor={`${sssCheckboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${sssCheckboxId}-1`}
                    name="superSalarySacrafice"
                    checked={superSalarySacrafice}
                    onCheckedChange={setSuperSalarySacrafice}
                />
                I make salary sacrafice superannuation contributions
            </label>

            <label
                htmlFor={`${vscCheckboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${vscCheckboxId}-1`}
                    name="superSalarySacrafice"
                    checked={additionalVoluntarySuperannuation}
                    onCheckedChange={setAdditionalVoluntarySuperannuation}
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
                defaultValue={
                    employment ? (employment.superPercent ?? "12.0") : "12.0"
                }
                forcedPrecision={1}
                className="max-w-20 pr-8 normal-nums"
                topLevelClassName="relative max-w-20"
            />

            <FormGrid>
            {superSalarySacrafice && (
                <>
                    {/* TODO: Implement this in the database and API */}
                    <NumberField
                        name="superSalarySacrafice"
                        label="Salary sacrafice super amount"
                        value={superSalarySacraficeAmount ?? "0.00"}
                        onValueChange={(value) =>
                            setSuperSalarySacraficeAmount(Number(value) ?? 0)
                        }
                        required={superSalarySacrafice}
                        forcedPrecision={2}
                        className="normal-nums"
                        prefix="$"
                    >
                        <ListSelectField
                            name="superSalarySacraficeUnit"
                            label="Frequency"
                            showLabel={false}
                            value={superSalarySacraficeUnit}
                            items={Object.entries(payFrequencies).map(
                                ([value, label]) => ({ label, value }),
                            )}
                            onValueChange={(value) =>
                                setSuperSalarySacraficeUnit(
                                    value as PayFrequency,
                                )
                            }
                            required={superSalarySacrafice}
                            className="w-fit rounded-s-none text-muted-foreground shadow-none hover:text-foreground"
                        />
                    </NumberField>
                </>
            )}

            {additionalVoluntarySuperannuation && (
                <>
                    {/* TODO: Implement this in the database and API */}
                    <NumberField
                        name="additionalVoluntarySuperannuationAmount"
                        label="Annual voluntary super contributions"
                        value={
                            additionalVoluntarySuperannuationAmount ?? "0.00"
                        }
                        onValueChange={(value) =>
                            setAdditionalVoluntarySuperannuationAmount(
                                Number(value) ?? 0,
                            )
                        }
                        required={additionalVoluntarySuperannuation}
                        forcedPrecision={2}
                        className="normal-nums"
                        prefix="$"
                    />
                </>
            )}
            </FormGrid>
        </>
    );
}
