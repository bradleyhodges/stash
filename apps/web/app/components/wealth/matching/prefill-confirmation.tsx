"use client";

import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import type { BillPaymentPrefill } from "@repo/shared/budget-matching/types";
import type { JSX } from "react";
import { useId } from "react";
import { dateLabel, money } from "@/lib/wealth/format";

export const BillPrefillConfirmation = ({
    prefill,
    current,
    selected,
    onSelect,
    currency,
    count,
    onBack,
    onKeep,
}: {
    prefill: BillPaymentPrefill;
    current: {
        [Key in keyof BillPaymentPrefill]?: BillPaymentPrefill[Key] | null;
    };
    selected: Record<keyof BillPaymentPrefill, boolean>;
    onSelect: (field: keyof BillPaymentPrefill, checked: boolean) => void;
    currency: string;
    count: number;
    onBack: () => void;
    onKeep: () => void;
}): JSX.Element => {
    const id = useId();
    const fields: {
        key: keyof BillPaymentPrefill;
        label: string;
        current: string;
        suggested: string;
        hint?: string;
    }[] = [
        {
            key: "amount",
            label: "Amount",
            current:
                current.amount == null
                    ? "Not set"
                    : money(current.amount, currency),
            suggested: money(prefill.amount, currency),
            hint: "Average of all selected payments, plus 10%.",
        },
        {
            key: "merchant",
            label: "Payee",
            current: current.merchant || "Not set",
            suggested: prefill.merchant ?? "",
        },
        {
            key: "frequency",
            label: "Cadence",
            current: current.frequency
                ? PLAN_FREQUENCIES[current.frequency]
                : "Not set",
            suggested: prefill.frequency
                ? PLAN_FREQUENCIES[prefill.frequency]
                : "",
        },
        {
            key: "nextDue",
            label: "Next due",
            current: current.nextDue ? dateLabel(current.nextDue) : "Not set",
            suggested: prefill.nextDue ? dateLabel(prefill.nextDue) : "",
        },
    ];

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                Choose which details to use from {count} selected{" "}
                {count === 1 ? "payment" : "payments"}. Only checked values will
                replace your current bill details.
            </p>

            <div className="divide-y divide-kumo-line">
                {fields
                    .filter((field) => prefill[field.key] != null)
                    .map((field) => (
                        <div
                            key={field.key}
                            className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                        >
                            <Checkbox
                                id={`${id}-${field.key}`}
                                aria-label={field.label}
                                checked={selected[field.key]}
                                onCheckedChange={(checked) =>
                                    onSelect(field.key, checked === true)
                                }
                                className="mt-0.5"
                            />

                            <div className="min-w-0 flex-1 space-y-2">
                                <label
                                    htmlFor={`${id}-${field.key}`}
                                    className="block cursor-pointer text-sm font-medium"
                                >
                                    {field.label}
                                </label>

                                <dl className="grid grid-cols-2 gap-x-4 text-sm">
                                    <div className="min-w-0">
                                        <dt className="text-xs text-kumo-subtle">
                                            Current
                                        </dt>

                                        <dd className="mt-1 wrap-break-word tabular-nums">
                                            {field.current}
                                        </dd>
                                    </div>

                                    <div className="min-w-0">
                                        <dt className="text-xs text-kumo-subtle">
                                            Suggested
                                        </dt>

                                        <dd className="mt-1 font-medium wrap-break-word tabular-nums">
                                            {field.suggested}
                                        </dd>
                                    </div>
                                </dl>

                                {field.hint && (
                                    <p className="text-xs text-kumo-subtle">
                                        {field.hint}
                                    </p>
                                )}
                            </div>
                        </div>
                    ))}
            </div>

            <p className="text-xs text-kumo-subtle">
                {prefill.frequency
                    ? "The schedule is an estimate from the gaps between selected payments."
                    : prefill.nextDue
                      ? "The next due date uses the average gap between payments. Each gap is within 3 days of the average. Your cadence will stay as it is."
                      : count < 2
                        ? "Select at least two payments to suggest a cadence and next due date. Your existing schedule will stay as it is."
                        : "These payments do not show a consistent schedule. Your existing schedule will stay as it is."}
            </p>

            <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={onBack}>
                    Back to matching
                </Button>

                <Button type="submit" variant="secondary" onClick={onKeep}>
                    Use rule only
                </Button>
            </div>
        </div>
    );
};
