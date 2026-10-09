"use client";
import { useState } from "react";
import { useIncome, useIncomeCommand } from "@/lib/income/client";
import { SelectField } from "../wealth/form";
import { LoadState } from "../wealth/workspace";

export function WeekPreference() {
    const query = useIncome();
    const save = useIncomeCommand();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (!query.data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );
    return (
        <div className="max-w-xs space-y-2 pt-3">
            <SelectField
                label="Week starts on"
                value={query.data.preferences.startOfWeek}
                disabled={pending}
                onChange={async (event) => {
                    const startOfWeek = Number(event.target.value);
                    setPending(true);
                    setError(null);
                    try {
                        await save({
                            action: "preference.weekStart",
                            startOfWeek,
                            requestId: crypto.randomUUID(),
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
                <p role="alert" className="text-destructive text-sm">
                    {error}
                </p>
            )}
        </div>
    );
}
