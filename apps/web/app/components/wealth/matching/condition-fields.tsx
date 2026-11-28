"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { TagInput } from "@repo/design-system/components/tag-input";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import { useId } from "react";

import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import type { MatchingDraft } from "./matching-draft";

export type { MatchingDraft } from "./matching-draft";
export { draftRule, matchingDraft } from "./matching-draft";

export function MatchingConditionFields({
    value,
    onChange,
}: {
    value: MatchingDraft;
    onChange: (draft: MatchingDraft) => void;
}) {
    const id = useId();
    const change = (patch: Partial<BillMatchingRule>) =>
        onChange({ ...value, rule: { ...value.rule, ...patch } });
    const merchantNames = [
        ...new Set([
            ...(value.rule.merchantId ? [value.merchantLabel] : []),
            ...value.merchantNames,
        ]),
    ];
    const changeMerchantNames = (names: string[]) => {
        const keepMerchantName = value.merchantNames.includes(
            value.merchantLabel,
        );
        onChange({
            ...value,
            rule: {
                ...value.rule,
                merchantId: names.includes(value.merchantLabel)
                    ? value.rule.merchantId
                    : null,
            },
            // The exact merchant chip represents its ID, not an extra name condition.
            merchantNames: names.filter(
                (name) =>
                    !value.rule.merchantId ||
                    name !== value.merchantLabel ||
                    keepMerchantName,
            ),
        });
    };
    const choices = [
        {
            key: "merchant" as const,
            label: "Merchant name",
            summary: "Match any listed name exactly",
            order: 1,
        },
        {
            key: "amount" as const,
            label: "Purchase amount",
            summary: "Exact charge amount with optional leeway either side",
            order: 2,
        },
        {
            key: "frequency" as const,
            label: "Time since the last charge",
            summary: "Days between charges with optional leeway either side",
            order: 3,
        },
        {
            key: "keywords" as const,
            label: "Description words",
            summary: "Every word or phrase must appear exactly",
            order: 4,
        },
    ];

    return (
        <fieldset className="space-y-3">
            <legend className="mb-1 flex flex-row items-center gap-0.5 text-sm font-semibold text-[#32373d]">
                Match conditions for future payments
                <span className="text-base leading-none font-semibold text-red-600 dark:text-red-300">
                    *
                </span>
            </legend>

            <p className="text-xs text-kumo-subtle">
                <strong className="font-medium">
                    All selected conditions must match.
                </strong>{" "}
                Only booked expenses in {value.rule.currency} are linked.
            </p>

            {choices.map((choice) => (
                <div
                    key={choice.key}
                    className="rounded-lg border border-kumo-line p-3"
                >
                    <label
                        htmlFor={`${id}-${choice.key}`}
                        className="flex min-h-8 cursor-pointer items-center gap-3"
                    >
                        <Checkbox
                            id={`${id}-${choice.key}`}
                            checked={value[choice.key]}
                            onCheckedChange={(checked) =>
                                onChange({
                                    ...value,
                                    [choice.key]: checked === true,
                                    rule: {
                                        ...value.rule,
                                        ...(checked &&
                                        choice.key === "amount" &&
                                        value.rule.amount === null
                                            ? { amount: 0 }
                                            : {}),
                                        ...(checked &&
                                        choice.key === "frequency" &&
                                        value.rule.intervalDays === null
                                            ? {
                                                  intervalDays: 30,
                                                  intervalToleranceDays: 3,
                                              }
                                            : {}),
                                    },
                                })
                            }
                        />
                        <span className="min-w-0">
                            <span className="block text-sm font-medium">
                                {choice.label}
                            </span>
                            <span className="block text-xs text-kumo-subtle">
                                {choice.summary}
                            </span>
                        </span>
                    </label>

                    {value[choice.key] && (
                        <div className="mt-3 pl-7">
                            <MatchingConditionInputs
                                kind={choice.key}
                                value={value}
                                change={change}
                                merchantNames={merchantNames}
                                changeMerchantNames={changeMerchantNames}
                            />
                        </div>
                    )}
                </div>
            ))}
        </fieldset>
    );
}

function MatchingConditionInputs({
    kind,
    value,
    change,
    merchantNames,
    changeMerchantNames,
}: {
    kind: "merchant" | "amount" | "frequency" | "keywords";
    value: MatchingDraft;
    change: (patch: Partial<BillMatchingRule>) => void;
    merchantNames: string[];
    changeMerchantNames: (names: string[]) => void;
}) {
    return (
        <>
            {kind === "merchant" && (
                <Field
                    label="Match any of these names..."
                    name="matchingMerchant"
                    value={merchantNames.join("\n")}
                    required
                    hint="Press Enter to add a merchant name."
                    hintClassName="text-xs"
                >
                    {(control) => (
                        <TagInput
                            {...control}
                            name="matchingMerchant"
                            inlineTags={false}
                            maxLength={200}
                            maxTags={20}
                            required
                            placeholder="Type a merchant name and press Enter"
                            value={merchantNames}
                            onValueChange={changeMerchantNames}
                        />
                    )}
                </Field>
            )}
            {kind === "amount" && (
                <FormGrid>
                    <MoneyField
                        key={`amount-${value.rule.id}`}
                        label="Charge amount"
                        name="matchingAmount"
                        currency={value.rule.currency}
                        defaultValue={value.rule.amount ?? 0}
                        min="0.01"
                        onInput={(event) =>
                            change({
                                amount: Number(
                                    event.currentTarget.value.replaceAll(
                                        ",",
                                        "",
                                    ),
                                ),
                            })
                        }
                    />
                    <MoneyField
                        label="Allow plus or minus"
                        name="matchingTolerance"
                        currency={value.rule.currency}
                        defaultValue={value.rule.amountTolerance}
                        min="0"
                        onInput={(event) =>
                            change({
                                amountTolerance: Number(
                                    event.currentTarget.value.replaceAll(
                                        ",",
                                        "",
                                    ),
                                ),
                            })
                        }
                    />
                </FormGrid>
            )}
            {kind === "frequency" && (
                <>
                    <FormGrid>
                        <NumberField
                            label="Days between charges"
                            name="matchingInterval"
                            decimals={0}
                            min={1}
                            max={730}
                            required
                            defaultValue={value.rule.intervalDays ?? 30}
                            onInput={(event) =>
                                change({
                                    intervalDays: Number(
                                        event.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                        />
                        <NumberField
                            label="Allow plus or minus days"
                            name="matchingIntervalTolerance"
                            decimals={0}
                            min={0}
                            max={60}
                            defaultValue={value.rule.intervalToleranceDays}
                            onInput={(event) =>
                                change({
                                    intervalToleranceDays: Number(
                                        event.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                        />
                    </FormGrid>
                    {!value.rule.seedTransactions.length && (
                        <p className="mt-2 text-xs text-kumo-subtle">
                            Choose a past payment to establish the last charge.
                        </p>
                    )}
                </>
            )}
            {kind === "keywords" && (
                <Field
                    label="Words or phrases"
                    name="matchingKeywords"
                    value={value.rule.descriptionKeywords.join("\n")}
                    required
                    hint="Press Enter to add a word or phrase. Every entry must appear in the description."
                >
                    {(field) => (
                        <TagInput
                            {...field}
                            name="matchingKeywords"
                            value={value.rule.descriptionKeywords}
                            onValueChange={(descriptionKeywords) =>
                                change({
                                    descriptionKeywords,
                                })
                            }
                            minLength={2}
                            maxLength={100}
                            maxTags={12}
                            required
                            placeholder="Add a word or phrase"
                        />
                    )}
                </Field>
            )}
        </>
    );
}
