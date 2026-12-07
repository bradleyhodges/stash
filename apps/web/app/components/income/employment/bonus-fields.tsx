"use client";

import { SelectSeparator } from "@repo/design-system/components/select";
import { Separator } from "@repo/design-system/components/separator";
import { IconCurrencyDollar, IconPercentage } from "@tabler/icons-react";
import {
    AnimatePresence,
    domAnimation,
    LazyMotion,
    useReducedMotion,
} from "motion/react";
import * as m from "motion/react-m";
import type { ReactElement } from "react";
import { useId, useState } from "react";
import type { Employment } from "@/lib/income/types";
import { FormCheckbox } from "../../wealth/forms/form-checkbox";
import { FormGrid } from "../../wealth/forms/form-layout";
import { MoneyField, NumberField } from "../../wealth/forms/number-field";
import { SelectField } from "../../wealth/forms/select-field";

type BonusType = "amount" | "percent";

/** Lets users switch between fixed and percentage bonuses and clears the controls when bonuses are disabled. */
export const BonusFields = ({
    employment,
}: {
    employment?: Employment;
}): ReactElement => {
    const checkboxId = useId();
    const reducedMotion = useReducedMotion();
    const [bonusType, setBonusType] = useState<BonusType>(
        employment?.annualBonusPercent != null ? "percent" : "amount",
    );
    const [paysBonuses, setPaysBonuses] = useState(
        employment?.annualBonusAmount != null ||
            employment?.annualBonusPercent != null,
    );
    const [bonusAmount, setBonusAmount] = useState(
        employment?.annualBonusAmount ?? null,
    );
    const [bonusFrequency, setBonusFrequency] = useState(
        employment?.bonusFrequency ?? null,
    );
    const [bonusPercent, setBonusPercent] = useState(
        employment?.annualBonusPercent ?? null,
    );

    /** Clears hidden controls so reopening bonuses starts with an empty value. */
    const clearBonusFields = (): void => {
        setBonusAmount(null);
        setBonusFrequency(null);
        setBonusPercent(null);
    };

    /**
     * Toggles the bonus fields and clears their values when disabled.
     *
     * @param checked - Whether the employer currently pays bonuses.
     */
    const handlePaysBonusesChange = (checked: boolean): void => {
        setPaysBonuses(checked);

        if (!checked) clearBonusFields();
    };

    return (
        <LazyMotion features={domAnimation}>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <FormCheckbox
                    label="This employer pays bonuses"
                    id={`${checkboxId}-1`}
                    name="paysBonuses"
                    defaultChecked={paysBonuses}
                    onCheckedChange={(checked) =>
                        handlePaysBonusesChange(checked)
                    }
                />
                This employer pays bonuses
            </label>

            <AnimatePresence initial={false}>
                {paysBonuses && (
                    <m.div
                        initial={reducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reducedMotion ? 0 : 0.1 }}
                        className="space-y-4 overflow-hidden"
                    >
                        <Separator />

                        <FormGrid className="sm:grid-cols-1 md:grid-cols-3">
                            <SelectField
                                name="bonusType"
                                label="Bonus type"
                                defaultValue={bonusType ?? ""}
                                onValueChange={(value) =>
                                    setBonusType(value as BonusType)
                                }
                                required={paysBonuses}
                                items={[
                                    {
                                        label: "Fixed amount",
                                        value: "amount",
                                        icon: (
                                            <IconCurrencyDollar
                                                stroke={2}
                                                className="text-gray-500"
                                            />
                                        ),
                                    },
                                    {
                                        label: "Percentage",
                                        value: "percent",
                                        icon: (
                                            <IconPercentage
                                                stroke={2}
                                                className="text-gray-500"
                                            />
                                        ),
                                    },
                                ]}
                            ></SelectField>

                            {bonusType === "amount" ? (
                                <MoneyField
                                    name="annualBonusAmount"
                                    label="Bonus amount"
                                    required={true}
                                    defaultValue={bonusAmount ?? "0.00"}
                                    onValueChange={(value) =>
                                        setBonusAmount(Number(value) ?? null)
                                    }
                                    allowCents={true}
                                    forcedPrecision={2}
                                    className="normal-nums"
                                />
                            ) : (
                                <NumberField
                                    name="annualBonusPercent"
                                    label="Bonus percentage"
                                    suffix="%"
                                    min="0"
                                    max="100"
                                    defaultValue={bonusPercent ?? "0"}
                                    required={true}
                                    onValueChange={(value) =>
                                        setBonusPercent(Number(value) ?? null)
                                    }
                                    className="pr-8 text-right normal-nums"
                                />
                            )}

                            <SelectField
                                name="bonusFrequency"
                                label="Bonus frequency"
                                defaultValue={bonusFrequency ?? ""}
                                required={paysBonuses}
                                onValueChange={(value) =>
                                    setBonusFrequency(
                                        value as Employment["bonusFrequency"],
                                    )
                                }
                            >
                                <option value="" disabled>
                                    Not set
                                </option>

                                <SelectSeparator />

                                {Object.entries({
                                    annum: "Annually",
                                    month: "Monthly",
                                    fortnight: "Fortnightly",
                                    week: "Weekly",
                                    day: "Daily",
                                    percent: "Percentage",
                                }).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </SelectField>
                        </FormGrid>
                    </m.div>
                )}
            </AnimatePresence>
        </LazyMotion>
    );
};
