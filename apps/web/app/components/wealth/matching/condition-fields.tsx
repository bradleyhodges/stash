"use client";

import { billRuleInput } from "@repo/database/budget-matching/inputs";
import { billMerchantNames } from "@repo/database/budget-matching/matcher";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { TagInput } from "@repo/design-system/components/tag-input";
import { Textarea } from "@repo/design-system/components/textarea";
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
    merchantLabel: string;
    merchantText: string;
}

export function matchingDraft(
    rule: BillMatchingRule,
    merchantLabel = "",
): MatchingDraft {
    return {
        rule,
        merchant: Boolean(rule.merchantId || billMerchantNames(rule).length),
        amount: rule.amount !== null,
        frequency: rule.intervalDays !== null,
        keywords: rule.descriptionKeywords.length > 0,
        merchantLabel:
            merchantLabel || rule.merchantName || "Selected merchant",
        merchantText: billMerchantNames(rule).join("\n"),
    };
}

export function draftRule(draft: MatchingDraft): BillMatchingRule {
    return {
        ...billRuleInput(draft.rule),
        merchantId: draft.merchant ? draft.rule.merchantId : null,
        merchantName: null,
        merchantNames: draft.merchant
            ? billMerchantNames({
                  merchantName: null,
                  merchantNames: draft.merchantText.split("\n"),
              })
            : [],
        amount: draft.amount ? draft.rule.amount : null,
        amountTolerance: draft.amount ? draft.rule.amountTolerance : 0,
        intervalDays: draft.frequency ? draft.rule.intervalDays : null,
        intervalToleranceDays: draft.frequency
            ? draft.rule.intervalToleranceDays
            : 0,
        descriptionKeywords: draft.keywords
            ? draft.rule.descriptionKeywords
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
            label: "Merchant names",
            summary: "Match any listed name",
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
                            {choice.key === "merchant" && (
                                <div className="space-y-3">
                                    {value.rule.merchantId && (
                                        <p className="text-sm">
                                            {value.merchantLabel}
                                            <span className="ml-2 text-kumo-subtle text-xs">
                                                Exact match
                                            </span>
                                        </p>
                                    )}
                                    <Field
                                        label={
                                            value.rule.merchantId
                                                ? "Other merchant names"
                                                : "Merchant names to match"
                                        }
                                        name="matchingMerchant"
                                        required={!value.rule.merchantId}
                                        hint="Enter one name per line. Any name can match; the other selected conditions still apply."
                                    >
                                        {(control) => (
                                            <Textarea
                                                {...control}
                                                name="matchingMerchant"
                                                rows={3}
                                                maxLength={4020}
                                                required={
                                                    !value.rule.merchantId
                                                }
                                                value={value.merchantText}
                                                onChange={(event) =>
                                                    onChange({
                                                        ...value,
                                                        merchantText:
                                                            event.target.value,
                                                    })
                                                }
                                            />
                                        )}
                                    </Field>
                                </div>
                            )}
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
                                    required
                                    hint="Press Enter to add a word or phrase. Every entry must appear in the description."
                                >
                                    {(field) => (
                                        <TagInput
                                            {...field}
                                            name="matchingKeywords"
                                            value={
                                                value.rule.descriptionKeywords
                                            }
                                            onValueChange={(
                                                descriptionKeywords,
                                            ) =>
                                                change({ descriptionKeywords })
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
                        </div>
                    )}
                </div>
            ))}
        </fieldset>
    );
}
