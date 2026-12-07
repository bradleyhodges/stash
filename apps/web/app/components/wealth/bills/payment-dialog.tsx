"use client";

import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type {
    PlanAccount,
    RoutedEntry,
} from "@repo/shared/budget/allocation-types";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import type { JSX } from "react";
import { useState } from "react";
import { useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { dateLabel, money } from "@/lib/wealth/format";
import { BudgetCalendarOptions } from "../budget/calendar-options";
import { EntryDialog } from "../forms/entry-dialog";
import { today } from "../forms/values";
import { TextLink } from "../shared/text-link";
import { PaymentDayNotice } from "./payment-day";

/** Keeps occurrence details on Bills while editing the source's shared preferences. */
export const BillsPaymentDialog = ({
    occurrence,
    entry,
    account,
    asOf = today(),
    editHref,
    onClose,
}: {
    occurrence: PlanOccurrence;
    entry: RoutedEntry;
    account?: PlanAccount;
    asOf?: string;
    editHref?: string;
    onClose: () => void;
}): JSX.Element => {
    const save = useBudgetPlanCommand();
    const [calendarDraft, setCalendarDraft] = useState<boolean>();
    const [remindersDraft, setRemindersDraft] = useState<boolean>();
    const [saving, setSaving] = useState(false);
    const savedCalendar = entry.showInBillsCalendar ?? true;
    const savedReminders = entry.notifyUpcomingPayments ?? false;
    const showInBillsCalendar = calendarDraft ?? savedCalendar;
    const notifyUpcomingPayments = remindersDraft ?? savedReminders;
    const dirty =
        showInBillsCalendar !== savedCalendar ||
        notifyUpcomingPayments !== savedReminders;
    const status =
        occurrence.date < asOf
            ? "Past scheduled payment"
            : occurrence.date === asOf
              ? "Scheduled today"
              : "Upcoming scheduled payment";

    return (
        <EntryDialog
            initiallyOpen
            url={false}
            onClose={onClose}
            title={<span className="wrap-anywhere">{entry.name}</span>}
            description="Scheduled payment details"
            submitLabel="Save preferences"
            submitDisabled={!dirty}
            successMessage="Calendar and reminder preferences saved"
            dirty={dirty}
            trackFormChanges={false}
            onSubmit={async (_, requestId) => {
                setSaving(true);
                try {
                    await save({
                        action: "calendar.save",
                        requestId,
                        preferences: {
                            sourceKey: entry.id,
                            showInBillsCalendar,
                            notifyUpcomingPayments,
                        },
                    });
                } finally {
                    setSaving(false);
                }
            }}
        >
            <div>
                <p className="text-2xl font-semibold tabular-nums">
                    {money(entry.amount, entry.currency)}
                </p>

                <p className="mt-1 text-sm">
                    {dateLabel(occurrence.date)} · {status}
                </p>

                <p className="mt-2 text-sm text-kumo-subtle">
                    This schedule does not confirm that money has moved.
                </p>
            </div>

            <PaymentDayNotice date={occurrence.date} />

            <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-5 gap-y-3 text-sm">
                <dt className="text-kumo-subtle">Type</dt>

                <dd>{entry.direction === "income" ? "Income" : "Expense"}</dd>

                <dt className="text-kumo-subtle">Frequency</dt>

                <dd>{PLAN_FREQUENCIES[entry.frequency]}</dd>

                <dt className="text-kumo-subtle">Category</dt>

                <dd className="wrap-break-word">{entry.category}</dd>

                {entry.merchant && (
                    <>
                        <dt className="text-kumo-subtle">Payee</dt>

                        <dd className="wrap-break-word">{entry.merchant}</dd>
                    </>
                )}

                {account && (
                    <>
                        <dt className="text-kumo-subtle">
                            {entry.direction === "income"
                                ? "Receiving account"
                                : "Paying account"}
                        </dt>

                        <dd className="wrap-break-word">{account.name}</dd>
                    </>
                )}
            </dl>

            <div className="space-y-3 border-t border-kumo-line pt-5">
                <BudgetCalendarOptions
                    showInBillsCalendar={showInBillsCalendar}
                    notifyUpcomingPayments={notifyUpcomingPayments}
                    onShowInBillsCalendarChange={setCalendarDraft}
                    onNotifyUpcomingPaymentsChange={setRemindersDraft}
                    disabled={saving}
                />

                <p className="text-sm text-kumo-subtle">
                    These preferences apply to all scheduled payments for this
                    budget item.
                </p>
            </div>

            {editHref && (
                <TextLink href={editHref} prefetch={false}>
                    Edit budget item
                </TextLink>
            )}
        </EntryDialog>
    );
};
