"use client";

import { billRuleInput } from "@repo/database/budget-matching/inputs";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { useId } from "react";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";

export interface MatchingDraft {
    rule: BillMatchingRule;
    merchant: boolean;
    amount: boolean;
    frequency: boolean;
    keywords: boolean;
    keywordText: string;
    merchantLabel: string;
}

export function matchingDraft(
    rule: BillMatchingRule,
    merchantLabel = "",
): MatchingDraft {
    return {
        rule,
        merchant: Boolean(rule.merchantId || rule.merchantName),
        amount: rule.amount !== null,
        frequency: rule.intervalDays !== null,
        keywords: rule.descriptionKeywords.length > 0,
        keywordText: rule.descriptionKeywords.join(", "),
        merchantLabel:
            merchantLabel || rule.merchantName || "Selected merchant",
    };
}

export function draftRule(draft: MatchingDraft): BillMatchingRule {
    return {
        ...billRuleInput(draft.rule),
        merchantId: draft.merchant ? draft.rule.merchantId : null,
        merchantName: draft.merchant ? draft.rule.merchantName : null,
        amount: draft.amount ? draft.rule.amount : null,
        amountTolerance: draft.amount ? draft.rule.amountTolerance : 0,
        intervalDays: draft.frequency ? draft.rule.intervalDays : null,
        intervalToleranceDays: draft.frequency
            ? draft.rule.intervalToleranceDays
            : 0,
        descriptionKeywords: draft.keywords
            ? [
                  ...new Set(
                      draft.keywordText
                          .split(",")
                          .map((value) => value.trim())
                          .filter(Boolean),
                  ),
              ]
            : [],
    };
}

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
    const choices = [
        {
            key: "merchant" as const,
            label: "Merchant name",
            summary: value.merchantLabel,
        },
        {
            key: "amount" as const,
            label: "Purchase amount",
            summary: "Allow a small difference in the charge",
        },
        {
            key: "frequency" as const,
            label: "Time since the last charge",
            summary: "Only link payments at the expected interval",
        },
        {
            key: "keywords" as const,
            label: "Description words",
            summary: "Every word or phrase must appear",
        },
    ];
    return (
        <fieldset className="space-y-3">
            <legend className="mb-2 font-medium text-sm">
                Match future payments by
            </legend>
            <p className="text-kumo-subtle text-xs">
                All selected conditions must match. Only booked expenses in{" "}
                {value.rule.currency} are linked.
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
                            <span className="block font-medium text-sm">
                                {choice.label}
                            </span>
                            <span className="block text-kumo-subtle text-xs">
                                {choice.summary}
                            </span>
                        </span>
                    </label>
                    {value[choice.key] && (
                        <div className="mt-3 pl-7">
                            {choice.key === "merchant" &&
                                (value.rule.merchantId ? (
                                    <p className="text-sm">
                                        {value.merchantLabel}
                                        <span className="ml-2 text-kumo-subtle text-xs">
                                            Exact match
                                        </span>
                                    </p>
                                ) : (
                                    <Field
                                        label="Merchant name to match"
                                        name="matchingMerchant"
                                        value={value.rule.merchantName ?? ""}
                                        required
                                        maxLength={200}
                                        onChange={(event) =>
                                            change({
                                                merchantName:
                                                    event.target.value || null,
                                            })
                                        }
                                    />
                                ))}
                            {choice.key === "amount" && (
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
                                        defaultValue={
                                            value.rule.amountTolerance
                                        }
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
                            {choice.key === "frequency" && (
                                <>
                                    <FormGrid>
                                        <NumberField
                                            label="Days between charges"
                                            name="matchingInterval"
                                            decimals={0}
                                            min={1}
                                            max={730}
                                            required
                                            defaultValue={
                                                value.rule.intervalDays ?? 30
                                            }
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
                                            defaultValue={
                                                value.rule.intervalToleranceDays
                                            }
                                            onInput={(event) =>
                                                change({
                                                    intervalToleranceDays:
                                                        Number(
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
                                        <p className="mt-2 text-kumo-subtle text-xs">
                                            Choose a past payment to establish
                                            the last charge.
                                        </p>
                                    )}
                                </>
                            )}
                            {choice.key === "keywords" && (
                                <Field
                                    label="Words or phrases"
                                    name="matchingKeywords"
                                    required
                                    value={value.keywordText}
                                    maxLength={1200}
                                    onChange={(event) =>
                                        onChange({
                                            ...value,
                                            keywordText: event.target.value,
                                        })
                                    }
                                    hint="Separate words or phrases with commas."
                                />
                            )}
                        </div>
                    )}
                </div>
            ))}
        </fieldset>
    );
}
