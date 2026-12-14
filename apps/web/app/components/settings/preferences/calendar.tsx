"use client";

import { Button } from "@repo/design-system/components/button";
import {
    annualStartMonthDays,
    type FinancialCalendarPreferences,
} from "@repo/shared/wealth/financial-calendar";
import { type FormEvent, type ReactElement, useState } from "react";
import {
    useCalendarPreferences,
    useSaveCalendarPreferences,
} from "@/lib/wealth/calendar-preferences";
import { FieldSample, FieldsSample } from "../../loading/fields";
import {
    SelectField,
    TimezoneSelectField,
} from "../../wealth/forms/select-field";
import { LoadState, RefreshNotice } from "../../wealth/shared/load-state";

const MONTH_FORMATTER = new Intl.DateTimeFormat("en", {
    month: "long",
    timeZone: "UTC",
});

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
    value: index + 1,
    label: MONTH_FORMATTER.format(Date.UTC(2001, index, 1)),
}));

/** Edit a complete calendar atomically, preserving unsaved choices on network failure. */
export const CalendarPreferences = (): ReactElement => {
    const query = useCalendarPreferences();
    const save = useSaveCalendarPreferences();
    const [draft, setDraft] = useState<FinancialCalendarPreferences | null>(
        null,
    );
    const current = draft ?? query.data;

    /** Clear the previous result when editing, keeping the saved calendar unchanged. */
    const update = (next: FinancialCalendarPreferences): void => {
        save.reset();
        setDraft(next);
    };

    /** Submit only once and replace the draft only after the server confirms persistence. */
    const submit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        if (!current || save.isPending) return;
        save.mutate(current, { onSuccess: () => setDraft(null) });
    };

    if (!current || !query.data)
        return (
            <LoadState
                label="Loading calendar preferences…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <div className="grid gap-4">
                    <div className="space-y-1 text-sm">
                        <p className="font-medium">Financial year</p>
                        <p>Start of the financial year and quarters</p>
                    </div>
                    <FieldsSample labels={["Start month", "Start day"]} />
                    <FieldSample label="Calendar time zone" />
                    <div skullet-block="" className="h-9 w-24 rounded-lg" />
                </div>
            </LoadState>
        );

    const dirty =
        current.startMonth !== query.data.startMonth ||
        current.startDay !== query.data.startDay ||
        current.timeZone !== query.data.timeZone;

    return (
        <form
            onSubmit={submit}
            aria-busy={save.isPending}
            className="grid gap-4"
        >
            <div>
                <h3 className="text-sm font-medium">Financial year</h3>

                <p className="mt-1 text-sm text-kumo-subtle">
                    Set the calendar used by the overview quarter countdown.
                    Reports and snapshot dates keep their existing settings.
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                    label="Start month"
                    value={current.startMonth}
                    disabled={save.isPending}
                    onValueChange={(value) => {
                        const startMonth = Number(value);
                        update({
                            ...current,
                            startMonth,
                            startDay: Math.min(
                                current.startDay,
                                annualStartMonthDays(startMonth),
                            ),
                        });
                    }}
                >
                    {MONTH_OPTIONS.map((month) => (
                        <option key={month.value} value={month.value}>
                            {month.label}
                        </option>
                    ))}
                </SelectField>

                <SelectField
                    label="Start day"
                    value={current.startDay}
                    disabled={save.isPending}
                    hint="The start date must exist every year."
                    onValueChange={(value) =>
                        update({ ...current, startDay: Number(value) })
                    }
                >
                    {Array.from(
                        { length: annualStartMonthDays(current.startMonth) },
                        (_, index) => index + 1,
                    ).map((day) => (
                        <option key={day} value={day}>
                            {day}
                        </option>
                    ))}
                </SelectField>
            </div>

            <TimezoneSelectField
                label="Calendar time zone"
                value={current.timeZone}
                disabled={save.isPending}
                hint="The countdown changes at midnight in this time zone. Initially uses your instance time zone."
                onValueChange={(timeZone) => update({ ...current, timeZone })}
            />

            <div className="flex flex-wrap items-center gap-3">
                <Button
                    type="submit"
                    variant="primary"
                    disabled={!dirty || save.isPending}
                >
                    {save.isPending ? "Saving…" : "Save calendar"}
                </Button>

                <p role="status" className="text-sm text-kumo-subtle">
                    {save.isSuccess
                        ? "Calendar saved."
                        : dirty
                          ? "You have unsaved changes."
                          : ""}
                </p>
            </div>

            {save.error && (
                <p role="alert" className="text-sm text-destructive">
                    {save.error.message}
                </p>
            )}

            <RefreshNotice
                error={query.error}
                retry={() => void query.refetch()}
                isFetching={query.isFetching}
            />
        </form>
    );
};
