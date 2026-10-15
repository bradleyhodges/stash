"use client";

import {
    suggestBillConditions,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import type {
    BillMatchingRule,
    BillPaymentPrefill,
} from "@repo/database/budget-matching/types";
import { createPublicId } from "@repo/database/records/identifiers";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { type ReactElement, useId, useRef, useState } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { useBillMatchingCommand } from "@/lib/wealth/bill-matching";
import { billMatchingRuleSchema } from "@/lib/wealth/budget-schemas";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import {
    draftRule,
    MatchingConditionFields,
    type MatchingDraft,
    matchingDraft,
} from "./condition-fields";
import { BillPrefillConfirmation } from "./prefill-confirmation";
import { BillTransactionPicker } from "./transaction-picker";

export interface BillSource {
    id: string;
    name: string;
    currency: string;
    merchant?: string;
    amount?: number | null;
    frequency?: BillPaymentPrefill["frequency"];
    nextDue?: string | null;
}

export function BillRuleDialog({
    rule,
    source,
    sources = [],
    initialTransactions = [],
    trigger,
    onApply,
}: {
    rule?: BillMatchingRule;
    source?: BillSource;
    sources?: BillSource[];
    initialTransactions?: Transaction[];
    trigger?: ReactElement;
    onApply?: (
        rule: BillMatchingRule,
        prefill?: Partial<BillPaymentPrefill>,
    ) => void;
}) {
    const save = useBillMatchingCommand();
    const [draft, setDraft] = useState<MatchingDraft | null>(null);
    const [initial, setInitial] = useState("");
    const [chosen, setChosen] = useState<Transaction[]>([]);
    const [suggestionKey, setSuggestionKey] = useState(0);
    const [confirmation, setConfirmation] = useState<{
        rule: BillMatchingRule;
        prefill: BillPaymentPrefill;
        selected: Record<keyof BillPaymentPrefill, boolean>;
    } | null>(null);
    const usePrefill = useRef(true);
    const id = useId();
    const emptyRule = (): BillMatchingRule => ({
        id: createPublicId("matching_rule"),
        sourceKey: source?.id ?? "",
        name: source?.name ?? "",
        enabled: true,
        currency: source?.currency ?? initialTransactions[0]?.currency ?? "AUD",
        merchantId: null,
        merchantName: source?.merchant || null,
        amount: null,
        amountTolerance: 0,
        intervalDays: null,
        intervalToleranceDays: 0,
        descriptionKeywords: [],
        ...(initialTransactions.length
            ? suggestBillConditions(initialTransactions)
            : {}),
        seedTransactions: initialTransactions.map(transactionIdentity),
    });
    return (
        <EntryDialog
            title={
                confirmation
                    ? "Use past payment details?"
                    : rule
                      ? "Edit bill matching"
                      : "Set up bill matching"
            }
            description={
                confirmation
                    ? "Review the suggested bill details before applying them."
                    : "Choose past payments, then check the conditions for future charges."
            }
            trigger={
                trigger ?? (
                    <Button variant="tertiary">
                        {rule
                            ? "Edit matching"
                            : "Set up automatic payment matching"}
                    </Button>
                )
            }
            submitLabel={
                confirmation
                    ? "Use selected details"
                    : onApply
                      ? "Use this rule"
                      : "Save matching rule"
            }
            successMessage={
                onApply ? "Matching added to the item" : "Matching rule saved"
            }
            dirty={Boolean(
                draft && JSON.stringify(draftRule(draft)) !== initial,
            )}
            onOpen={() => {
                const next = rule ?? emptyRule();
                const initialDraft = matchingDraft(next, source?.merchant);
                setDraft(initialDraft);
                setInitial(JSON.stringify(draftRule(initialDraft)));
                setChosen(initialTransactions);
                setConfirmation(null);
                usePrefill.current = true;
                setSuggestionKey((key) => key + 1);
            }}
            onSubmit={async (_, requestId) => {
                if (!draft) return;
                if (confirmation && onApply) {
                    const { prefill, selected } = confirmation;
                    const details: Partial<BillPaymentPrefill> = {
                        ...(selected.amount ? { amount: prefill.amount } : {}),
                        ...(selected.merchant && prefill.merchant
                            ? { merchant: prefill.merchant }
                            : {}),
                        ...(selected.frequency && prefill.frequency
                            ? { frequency: prefill.frequency }
                            : {}),
                        ...(selected.nextDue && prefill.nextDue
                            ? { nextDue: prefill.nextDue }
                            : {}),
                    };
                    onApply(
                        confirmation.rule,
                        usePrefill.current && Object.keys(details).length
                            ? details
                            : undefined,
                    );
                    return;
                }
                const parsed = billMatchingRuleSchema.safeParse(
                    draftRule(draft),
                );
                if (!parsed.success)
                    throw new Error(
                        parsed.error.issues[0]?.message ??
                            "Check the matching conditions.",
                    );
                if (
                    onApply &&
                    parsed.data.sourceKey.startsWith("budget:") &&
                    parsed.data.seedTransactions.length
                ) {
                    const suggestion = await save({
                        action: "suggest",
                        transactionIds: parsed.data.seedTransactions,
                    });
                    if (!("prefill" in suggestion))
                        throw new Error(
                            "Payment details could not be suggested. Try again.",
                        );
                    setConfirmation({
                        rule: parsed.data,
                        prefill: suggestion.prefill,
                        selected: {
                            amount: true,
                            merchant: true,
                            frequency: true,
                            nextDue: true,
                        },
                    });
                    usePrefill.current = true;
                    return false;
                }
                if (onApply) onApply(parsed.data);
                else
                    await save({
                        action: "rule.save",
                        requestId,
                        rule: parsed.data,
                    });
            }}
        >
            {confirmation ? (
                <BillPrefillConfirmation
                    prefill={confirmation.prefill}
                    current={
                        source ??
                        sources.find(
                            (item) => item.id === confirmation.rule.sourceKey,
                        ) ??
                        {}
                    }
                    selected={confirmation.selected}
                    onSelect={(field, checked) =>
                        setConfirmation({
                            ...confirmation,
                            selected: {
                                ...confirmation.selected,
                                [field]: checked,
                            },
                        })
                    }
                    currency={confirmation.rule.currency}
                    count={confirmation.rule.seedTransactions.length}
                    onBack={() => setConfirmation(null)}
                    onKeep={() => {
                        usePrefill.current = false;
                    }}
                />
            ) : (
                draft && (
                    <>
                        {!source && (
                            <ListSelectField
                                label="Budget item"
                                name="matchingSource"
                                value={draft.rule.sourceKey || null}
                                items={[
                                    { value: null, label: "Choose an expense" },
                                    ...sources
                                        .filter(
                                            (item) =>
                                                (!rule &&
                                                    !initialTransactions.length &&
                                                    !draft.rule.seedTransactions
                                                        .length) ||
                                                item.currency ===
                                                    draft.rule.currency,
                                        )
                                        .map((item) => ({
                                            value: item.id,
                                            label: item.name,
                                        })),
                                ]}
                                onValueChange={(value) => {
                                    const target = sources.find(
                                        (item) => item.id === value,
                                    );
                                    if (
                                        target &&
                                        target.currency !== draft.rule.currency
                                    ) {
                                        setDraft(
                                            matchingDraft({
                                                ...emptyRule(),
                                                sourceKey: target.id,
                                                name: target.name,
                                                currency: target.currency,
                                                merchantName:
                                                    target.merchant || null,
                                            }),
                                        );
                                        setChosen([]);
                                        setSuggestionKey((key) => key + 1);
                                    } else
                                        setDraft({
                                            ...draft,
                                            rule: {
                                                ...draft.rule,
                                                sourceKey: value ?? "",
                                                name:
                                                    target?.name ??
                                                    draft.rule.name,
                                            },
                                        });
                                }}
                            />
                        )}
                        <Field
                            label="Rule name"
                            name="matchingName"
                            value={draft.rule.name}
                            maxLength={160}
                            required
                            onChange={(event) =>
                                setDraft({
                                    ...draft,
                                    rule: {
                                        ...draft.rule,
                                        name: event.target.value,
                                    },
                                })
                            }
                        />
                        <div className="flex flex-wrap items-center gap-3">
                            <BillTransactionPicker
                                currency={draft.rule.currency}
                                initial={chosen}
                                initialIdentities={draft.rule.seedTransactions}
                                onSelect={(rows, conditions, identities) => {
                                    setChosen(rows);
                                    const next = {
                                        ...draft.rule,
                                        ...conditions,
                                        ...(!identities.length
                                            ? {
                                                  intervalDays: null,
                                                  intervalToleranceDays: 0,
                                              }
                                            : {}),
                                        seedTransactions: identities,
                                    };
                                    setDraft(
                                        matchingDraft(
                                            next,
                                            rows[0]?.merchant ??
                                                draft.merchantLabel,
                                        ),
                                    );
                                    setSuggestionKey((key) => key + 1);
                                }}
                            />
                            <span className="text-kumo-subtle text-xs">
                                {draft.rule.seedTransactions.length
                                    ? `${draft.rule.seedTransactions.length} prior ${draft.rule.seedTransactions.length === 1 ? "payment" : "payments"} selected`
                                    : "Use examples to suggest a match"}
                            </span>
                        </div>

                        <MatchingConditionFields
                            key={suggestionKey}
                            value={draft}
                            onChange={setDraft}
                        />

                        <label
                            htmlFor={`${id}-active`}
                            className="flex min-h-10 items-center gap-2 text-sm"
                        >
                            <Checkbox
                                id={`${id}-active`}
                                checked={draft.rule.enabled}
                                onCheckedChange={(enabled) =>
                                    setDraft({
                                        ...draft,
                                        rule: {
                                            ...draft.rule,
                                            enabled: enabled === true,
                                        },
                                    })
                                }
                            />
                            Automatically link future payments
                        </label>
                    </>
                )
            )}
        </EntryDialog>
    );
}
