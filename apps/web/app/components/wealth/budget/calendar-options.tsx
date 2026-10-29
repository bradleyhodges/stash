"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { useId } from "react";

import { TextLink } from "../shared/text-link";

export function BudgetCalendarOptions({
    showInBillsCalendar,
    notifyUpcomingPayments,
    onShowInBillsCalendarChange,
    onNotifyUpcomingPaymentsChange,
    disabled = false,
}: {
    showInBillsCalendar: boolean;
    notifyUpcomingPayments: boolean;
    onShowInBillsCalendarChange: (value: boolean) => void;
    onNotifyUpcomingPaymentsChange: (value: boolean) => void;
    disabled?: boolean;
}) {
    const id = useId();

    return (
        <fieldset className="space-y-4">
            <legend className="mb-2 text-sm font-medium">
                Calendar and reminders
            </legend>

            <div className="-mx-2 flex flex-col gap-4 rounded-lg bg-accent px-4 py-3">
                <label
                    htmlFor={`${id}-calendar`}
                    className="flex h-5 min-h-0 cursor-pointer items-center gap-3 text-sm"
                >
                    <Checkbox
                        id={`${id}-calendar`}
                        name="showInBillsCalendar"
                        checked={showInBillsCalendar}
                        onCheckedChange={onShowInBillsCalendarChange}
                        disabled={disabled}
                    />
                    <span>Show in the bills calendar</span>
                </label>

                <label
                    htmlFor={`${id}-reminders`}
                    className="flex h-5 min-h-0 cursor-pointer items-center gap-3 text-sm"
                >
                    <Checkbox
                        id={`${id}-reminders`}
                        name="notifyUpcomingPayments"
                        checked={notifyUpcomingPayments}
                        onCheckedChange={onNotifyUpcomingPaymentsChange}
                        disabled={disabled}
                        aria-describedby={`${id}-reminders-help`}
                    />
                    <span>Notify me about upcoming payments</span>
                </label>
            </div>

            <div>
                <p
                    id={`${id}-reminders-help`}
                    className="text-sm leading-5 text-kumo-subtle"
                >
                    Reminders follow your{" "}
                    <TextLink href="/settings/notifications">
                        notification settings
                    </TextLink>
                    , even when this item is hidden from the calendar.
                </p>
            </div>
        </fieldset>
    );
}
