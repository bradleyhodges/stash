"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { useId } from "react";
import { TextLink } from "../shared/text-link";

/** Calendar visibility and reminders are independent preferences for a source. */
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
            <legend className="mb-3 font-medium text-sm">
                Calendar and reminders
            </legend>
            <label
                htmlFor={`${id}-calendar`}
                className="flex min-h-11 cursor-pointer items-start gap-3 text-sm"
            >
                <Checkbox
                    id={`${id}-calendar`}
                    name="showInBillsCalendar"
                    checked={showInBillsCalendar}
                    onCheckedChange={onShowInBillsCalendarChange}
                    disabled={disabled}
                    className="mt-0.5"
                />
                <span>Show in the bills calendar</span>
            </label>
            <div>
                <label
                    htmlFor={`${id}-reminders`}
                    className="flex min-h-11 cursor-pointer items-start gap-3 text-sm"
                >
                    <Checkbox
                        id={`${id}-reminders`}
                        name="notifyUpcomingPayments"
                        checked={notifyUpcomingPayments}
                        onCheckedChange={onNotifyUpcomingPaymentsChange}
                        disabled={disabled}
                        aria-describedby={`${id}-reminders-help`}
                        className="mt-0.5"
                    />
                    <span>Notify me about upcoming payments</span>
                </label>
                <p
                    id={`${id}-reminders-help`}
                    className="pl-7 text-kumo-subtle text-sm leading-5"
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
