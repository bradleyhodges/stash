"use client";

import { type ReactElement, useState } from "react";
import { useIncome, useIncomeCommand } from "@/lib/income/client";
import { randomUUID } from "@/lib/random-uuid";
import { FieldSample } from "../../loading/fields";
import { SelectField } from "../../wealth/forms/select-field";
import { LoadState } from "../../wealth/shared/load-state";

/**
 * Edits the start-of-week preference used by Income while retaining the saved value on
 * failure.
 */
export const WeekPreference = (): ReactElement => {
    const query = useIncome();
    const save = useIncomeCommand();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (!query.data)
        return (
            <LoadState
                label="Loading week preference…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <div className="max-w-sm">
                    <FieldSample label="Week starts on" />
                </div>
            </LoadState>
        );

    return (
        <div className="max-w-sm space-y-2">
            <SelectField
                label="Week starts on"
                value={query.data.preferences.startOfWeek}
                disabled={pending}
                onValueChange={async (value) => {
                    const startOfWeek = Number(value);
                    setPending(true);
                    setError(null);
                    try {
                        await save({
                            action: "preference.weekStart",
                            startOfWeek,
                            requestId: randomUUID(),
                        });
                    } catch (failure) {
                        setError(
                            failure instanceof Error
                                ? failure.message
                                : "Unable to update your preference.",
                        );
                    } finally {
                        setPending(false);
                    }
                }}
            >
                {[
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                    "Sunday",
                ].map((day, index) => (
                    <option value={index} key={day}>
                        {day}
                    </option>
                ))}
            </SelectField>

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}
        </div>
    );
};
