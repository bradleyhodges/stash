"use client";

import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type { BillPaymentPrefill } from "@repo/database/budget-matching/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { money } from "@/lib/wealth/format";

export function BillPrefillConfirmation({
    prefill,
    currency,
    count,
    onBack,
    onKeep,
}: {
    prefill: BillPaymentPrefill;
    currency: string;
    count: number;
    onBack: () => void;
    onKeep: () => void;
}) {
    return (
        <div className="space-y-5">
            <p className="text-kumo-subtle text-sm">
                Use these details from {count} selected{" "}
                {count === 1 ? "payment" : "payments"}? They will replace the
                current bill details.
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 text-sm">
                <dt className="text-kumo-subtle">Amount</dt>
                <dd className="font-medium tabular-nums">
                    {money(prefill.amount, currency)}
                    <span className="mt-1 block font-normal text-kumo-subtle text-xs">
                        Average of all selected payments, plus 10%.
                    </span>
                </dd>
                {prefill.merchant && (
                    <>
                        <dt className="text-kumo-subtle">Payee</dt>
                        <dd className="wrap-break-word min-w-0 font-medium">
                            {prefill.merchant}
                        </dd>
                    </>
                )}
                {prefill.frequency && (
                    <>
                        <dt className="text-kumo-subtle">Cadence</dt>
                        <dd className="font-medium">
                            {PLAN_FREQUENCIES[prefill.frequency]}
                        </dd>
                    </>
                )}
                {prefill.nextDue && (
                    <>
                        <dt className="text-kumo-subtle">Next due</dt>
                        <dd className="font-medium">
                            {new Intl.DateTimeFormat("en-AU", {
                                dateStyle: "medium",
                                timeZone: "UTC",
                            }).format(new Date(`${prefill.nextDue}T00:00:00Z`))}
                        </dd>
                    </>
                )}
            </dl>
            <p className="text-kumo-subtle text-xs">
                {prefill.frequency
                    ? "The schedule is an estimate from the gaps between selected payments."
                    : count < 2
                      ? "Select at least two payments to suggest a cadence and next due date. Your existing schedule will stay as it is."
                      : "These payments do not show a consistent supported cadence. Your existing schedule will stay as it is."}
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
}
