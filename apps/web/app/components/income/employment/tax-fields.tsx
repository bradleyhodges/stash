"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Separator } from "@repo/design-system/components/separator";
import { useId } from "react";
import type { Employment } from "@/lib/income/types";
import { NumberField } from "../../wealth/forms/number-field";

export function TaxFields({ employment }: { employment?: Employment }) {
    const checkboxId = useId();

    return (
        <>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="claimTaxFreeThreshold"
                    defaultChecked={employment?.claimTaxFreeThreshold ?? true}
                />
                Claim the tax-free threshold with this employer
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
        </>
    );
}
