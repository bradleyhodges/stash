"use client";

import type { PaymentDay } from "@repo/database/calendar/holidays";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { dateLabel } from "@/lib/wealth/format";

/** Fetch only the selected payment date; holiday datasets never enter the browser. */
export const PaymentDayNotice = ({ date }: { date: string }): JSX.Element => {
    const query = useQuery({
        queryKey: ["payment-day", date],
        queryFn: async ({ signal }): Promise<{ day: PaymentDay | null }> => {
            const response = await fetch(
                `/api/calendar/payment-day?date=${encodeURIComponent(date)}`,
                { signal },
            );
            if (!response.ok)
                throw new Error(
                    "Holiday information is temporarily unavailable",
                );

            return response.json();
        },
        staleTime: 60_000,
        retry: 1,
    });
    if (query.isPending)
        return (
            <p className="text-sm text-kumo-subtle" role="status">
                Checking public and bank holidays…
            </p>
        );
    if (query.error)
        return (
            <p className="text-sm text-kumo-subtle" role="status">
                Holiday information is unavailable. Check the payment date with
                your bank.
            </p>
        );
    const day = query.data.day;
    if (!day)
        return (
            <p className="text-sm text-kumo-subtle">
                Set your country and region in application settings to see
                holiday guidance.
            </p>
        );
    if (!day.weekend && !day.holidays.length)
        return (
            <p className="text-sm text-kumo-subtle">
                No public or bank holiday is listed for this date in your
                configured region.
            </p>
        );

    return (
        <p className="text-sm text-kumo-subtle">
            {day.holidays.length
                ? day.holidays.map((holiday) => holiday.name).join(", ")
                : "This payment falls on a weekend"}
            . The next business day is {dateLabel(day.nextBusinessDay)}. Your
            bank or payment provider may process it differently; the scheduled
            date has not changed.
        </p>
    );
};
