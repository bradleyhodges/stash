"use client";

import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import { useTransactionCommand } from "@/lib/transactions/client";
import type { RecurringSuggestion } from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";

export const SuggestionDecision = ({
    suggestion,
    dismiss = false,
}: {
    suggestion: RecurringSuggestion;
    dismiss?: boolean;
}): JSX.Element => {
    const save = useTransactionCommand();

    return (
        <EntryDialog
            title={dismiss ? "Dismiss suggestion" : "Add regular payment"}
            description={
                dismiss
                    ? "This payment pattern will no longer be suggested."
                    : suggestion.direction === "expense"
                      ? "Add this payment to your calendar and budget, with a matching rule based on its past payments. Only add it if it is not already covered by another budget item or loan repayment."
                      : "Add this income to your calendar and budget. Only add it if it is not already covered by employment, rental income or another budget item."
            }
            submitLabel={dismiss ? "Dismiss" : "Add to calendar"}
            successMessage={
                dismiss
                    ? "Suggestion dismissed"
                    : "Added to calendar and budget"
            }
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
};
