"use client";

import { Spinner } from "@repo/design-system/components/spinner";
import { type ReactElement, useState } from "react";
import {
    useSaveWealthPreferences,
    useWealthPreferences,
} from "@/lib/wealth/preferences";
import { ToggleSample } from "../../loading/fields";
import { LoadState } from "../../wealth/shared/load-state";
import { ToggleRow } from "../shared/toggle-row";

/** Saves whether loan projections include historical rate scenarios. */
export const LoanProjectionPreferences = (): ReactElement => {
    const query = useWealthPreferences();
    const save = useSaveWealthPreferences();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);

    /**
     * Persists the setting that controls historical rate scenarios in loan projections.
     *
     * @param value - Whether to use historical rate scenarios.
     */
    const update = async (value: boolean): Promise<void> => {
        setPending(true);
        setError(null);
        setSaved(false);
        try {
            await save({ useHistoricalRateScenarios: value });
            setSaved(true);
        } catch (failure) {
            setError(
                failure instanceof Error
                    ? failure.message
                    : "Unable to update your preference.",
            );
        } finally {
            setPending(false);
        }
    };

    if (!query.data)
        return (
            <LoadState
                label="Loading loan projection preferences…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <ToggleSample label="Use historical rate scenarios" />
            </LoadState>
        );

    return (
        <div aria-busy={pending}>
            <ToggleRow
                label="Use historical rate scenarios"
                description="Compare lower and higher rates based on past changes for eligible loans. Turn off to show only the current-rate estimate."
                checked={query.data.useHistoricalRateScenarios}
                disabled={pending}
                onChange={(value) => void update(value)}
            />

            <p
                role="status"
                className="flex flex-row items-center gap-1 text-sm text-kumo-subtle"
            >
                {pending ? (
                    <>
                        <Spinner className="size-3 text-kumo-subtle" />

                        <span>Saving…</span>
                    </>
                ) : saved ? (
                    "Preferences saved."
                ) : (
                    "Changes save automatically."
                )}
            </p>

            {error && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                    {error}
                </p>
            )}
        </div>
    );
};
