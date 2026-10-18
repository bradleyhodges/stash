"use client";

import { billRuleInput } from "@repo/database/budget-matching/inputs";
import { billMerchantNames } from "@repo/database/budget-matching/matcher";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { TagInput } from "@repo/design-system/components/tag-input";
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
    merchantNames: string[];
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
        merchantNames: billMerchantNames(rule),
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
                  merchantNames: draft.merchantNames,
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
    const merchantNames = [
        ...new Set([
            ...(value.rule.merchantId ? [value.merchantLabel] : []),
            ...value.merchantNames,
        ]),
    ];
    const changeMerchantNames = (names: string[]) =>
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
                    value.merchantNames.includes(name),
            ),
        });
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
            <legend className="mb-1 flex flex-row items-center gap-0.5 font-semibold text-[#32373d] text-sm">
                Match conditions for future payments
                <span className="font-semibold text-base text-red-600 leading-none dark:text-red-300">
                    *
                </span>
            </legend>

            <p className="text-kumo-subtle text-xs">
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
                        </div>
                    )}
                </div>
            ))}
            {/* 
            <div className="rounded-lg border border-kumo-line bg-kumo-tint/30 px-3 py-2 text-xs leading-5">
                <span className="font-medium">
                    A transaction matches when...
                </span>

                <output
                    aria-label="Rule expression"
                    className="wrap-break-word flex flex-col gap-0.5 pl-4 text-kumo-subtle"
                >
                    {value.merchantNames.length > 0 && (
                        <>
                            <span className="font-medium">
                                Merchant name is exactly...
                            </span>
                            <span className="flex flex-row flex-wrap items-center gap-1 truncate text-ellipsis pl-4 leading-none">
                                {value.merchantNames.map((name, index) => (
                                    <span
                                        className="flex items-center gap-1"
                                        key={`merchant-name${name}`}
                                    >
                                        {index > 0 && (
                                            <span className="font-medium">
                                                OR
                                            </span>
                                        )}
                                        <span className="font-mono">
                                            {name}
                                        </span>
                                    </span>
                                ))}
                            </span>
                        </>
                    )}
                </output>
            </div> */}
        </fieldset>
    );
}
