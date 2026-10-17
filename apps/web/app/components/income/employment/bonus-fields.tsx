"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { SelectSeparator } from "@repo/design-system/components/select";
import { Separator } from "@repo/design-system/components/separator";
import { IconCurrencyDollar, IconPercentage } from "@tabler/icons-react";
import { AnimatePresence, motion } from "framer-motion";
import { useId, useState } from "react";
import type { Employment } from "@/lib/income/types";
import { FormGrid } from "../../wealth/forms/form-layout";
import { MoneyField, NumberField } from "../../wealth/forms/number-field";
import { SelectField } from "../../wealth/forms/select-field";

type BonusType = "amount" | "percent";

export function BonusFields({ employment }: { employment?: Employment }) {
    const checkboxId = useId();
    const [bonusType, setBonusType] = useState<BonusType>("amount");
    const [paysBonuses, setPaysBonuses] = useState(
        employment?.annualBonusAmount !== null ||
            employment?.annualBonusPercent !== null,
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

    const clearBonusFields = () => {
        setBonusAmount(null);
        setBonusFrequency(null);
        setBonusPercent(null);
    };

    const handlePaysBonusesChange = (checked: boolean) => {
        setPaysBonuses(checked);
        if (!checked) {
            clearBonusFields();
        }
    };

    return (
        <>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="paysBonuses"
                    defaultChecked={paysBonuses}
                    onCheckedChange={(checked) =>
                        handlePaysBonusesChange(checked as boolean)
                    }
                />
                This employer pays bonuses
            </label>

            <AnimatePresence initial={false}>
                {paysBonuses && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.1 }}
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
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
