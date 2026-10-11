"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { useTransactionCommand } from "@/lib/transactions/client";
import type { RecurringSuggestion } from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";

export function SuggestionDecision({
    suggestion,
    dismiss = false,
}: {
    suggestion: RecurringSuggestion;
    dismiss?: boolean;
}) {
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title={dismiss ? "Dismiss suggestion" : "Add regular payment"}
            description={
                dismiss
                    ? "This payment pattern will no longer be suggested."
                    : "Add this pattern only if it is not already covered by employment, rental income, a loan repayment or another budget item. Review your connected plan first to avoid counting it twice."
            }
            submitLabel={dismiss ? "Dismiss" : "Add to calendar"}
            trigger={
                <Button variant={dismiss ? "ghost" : "secondary"}>
                    {dismiss ? "Dismiss" : "Review"}
                </Button>
            }
            onSubmit={() =>
                save({
                    action: dismiss ? "recurring.dismiss" : "recurring.accept",
                    key: suggestion.key,
                })
            }
        >
            <dl className="grid grid-cols-2 gap-3 text-sm">
                <dt>Payment</dt>
                <dd className="font-medium">{suggestion.name}</dd>
                <dt>Amount</dt>
                <dd>{money(suggestion.amount, suggestion.currency)}</dd>
                <dt>Frequency</dt>
                <dd>Every {suggestion.frequency}</dd>
                <dt>First observed</dt>
                <dd>{dateLabel(suggestion.firstDate)}</dd>
                <dt>Last observed</dt>
                <dd>{dateLabel(suggestion.lastDate)}</dd>
                <dt>Next estimated</dt>
                <dd>{dateLabel(suggestion.nextDue)}</dd>
                <dt>Evidence</dt>
                <dd>
                    {suggestion.occurrences} payments · {suggestion.confidence}{" "}
                    confidence
                </dd>
            </dl>
        </EntryDialog>
    );
}
