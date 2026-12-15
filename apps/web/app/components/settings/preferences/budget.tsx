"use client";

import {
    paydaySourceOptions,
    resolvePaydaySource,
} from "@repo/database/budget/payday-options";
import { Spinner } from "@repo/design-system/components/spinner";
import type { BudgetEditorState } from "@repo/shared/budget/editor-types";
import { type ReactElement, useState } from "react";
import { randomUUID } from "@/lib/random-uuid";
import { useBudgetPlan, useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { FieldSample, ToggleSample } from "../../loading/fields";
import { ListSelectField } from "../../wealth/forms/select-field";
import { LoadState } from "../../wealth/shared/load-state";
import { ToggleRow } from "../shared/toggle-row";

type DisplayPreference = keyof Pick<
    BudgetEditorState,
    "showCategoryTotals" | "showCents" | "paydaySource"
>;

/**
 * Updates each budget display preference and reports failures while keeping the current
 * settings visible.
 */
export const BudgetPreferences = (): ReactElement => {
    const query = useBudgetPlan();
    const save = useBudgetPlanCommand();
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);

    /**
     * Saves one budget display preference without replacing the other fields.
     *
     * @param key - The display preference to update.
     * @param value - The selected value for that preference.
     */
    const update = async <K extends DisplayPreference>(
        key: K,
        value: BudgetEditorState[K],
    ): Promise<void> => {
        setPending(true);
        setError(null);
        setSaved(false);
        try {
            await save({
                action: "preferences.save",
                requestId: randomUUID(),
                [key]: value,
            });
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
                label="Loading budget preferences…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <ToggleSample label="Show category totals" />
                <ToggleSample label="Show cents" />
                <div className="max-w-sm">
                    <FieldSample label="Default income plan" />
                </div>
            </LoadState>
        );

    return (
        <div aria-busy={pending}>
            <ToggleRow
                label="Show category totals"
                description="Show combined monthly, weekly and yearly amounts in each category heading."
                checked={query.data.editor?.showCategoryTotals ?? false}
                disabled={pending}
                onChange={(value) => void update("showCategoryTotals", value)}
            />

            <ToggleRow
                label="Show cents"
                description="Show cents in budget item amounts and category totals. Editing always keeps the exact amount."
                checked={query.data.editor?.showCents ?? true}
                disabled={pending}
                onChange={(value) => void update("showCents", value)}
            />

            <ListSelectField
                label="Default income plan"
                hint={
                    "Shown in “When your income arrives” when you open your budget."
                }
                value={resolvePaydaySource(
                    query.data,
                    query.data.editor?.paydaySource,
                )}
                items={paydaySourceOptions(query.data)}
                disabled={pending}
                onValueChange={(value) => {
                    if (value) void update("paydaySource", value);
                }}
                containerClassName="mb-4 max-w-sm"
            />

            <p
                role="status"
                className="flex min-h-5 flex-row items-center gap-1 text-sm text-kumo-subtle"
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
