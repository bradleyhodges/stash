"use client";

import type { VehicleDetails } from "@repo/database/wealth/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useQuery } from "@tanstack/react-query";
import { OptionalFields, SelectField } from "./form";

/** Loads only while the dialog is mounted; a failed read never clears existing associations. */
export function VehicleCostFields({ value }: { value?: VehicleDetails }) {
    const query = useQuery<{
        budgets: { id: string; name: string; currency: string }[];
    }>({
        queryKey: ["wealth", "asset-options"],
        queryFn: async ({ signal }) => {
            const response = await fetch("/api/wealth/asset-options", {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    "Expense budgets could not be loaded. Existing links will be kept.",
                );
            return response.json();
        },
        staleTime: 30_000,
        retry: false,
    });
    return (
        <OptionalFields
            title="Running-cost budgets"
            description="Link your existing registration, insurance and servicing expenses."
        >
            <p className="text-kumo-subtle text-xs leading-5">
                Choose expense budgets in the vehicle’s currency. Linking keeps
                the records associated; it does not create another expense or
                add to the vehicle’s value.
            </p>
            {query.data ? (
                <>
                    {(
                        [
                            ["registrationBudgetId", "Registration budget"],
                            ["insuranceBudgetId", "Insurance budget"],
                            ["servicingBudgetId", "Servicing budget"],
                        ] as const
                    ).map(([key, label]) => {
                        const selected = value?.[key];
                        return (
                            <SelectField
                                key={key}
                                name={key}
                                label={label}
                                defaultValue={selected ?? ""}
                            >
                                <option value="">No linked budget</option>
                                {selected &&
                                    !query.data.budgets.some(
                                        (b) => b.id === selected,
                                    ) && (
                                        <option value={selected}>
                                            Previously linked budget —
                                            unavailable
                                        </option>
                                    )}
                                {query.data.budgets.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name} ({b.currency})
                                    </option>
                                ))}
                            </SelectField>
                        );
                    })}
                    {!query.data.budgets.length && (
                        <p className="text-kumo-subtle text-xs">
                            Add an expense in Budget to link it here.
                        </p>
                    )}
                </>
            ) : query.isError ? (
                <div role="alert" className="space-y-2 text-sm">
                    <p>{query.error.message}</p>
                    <Button
                        variant="secondary"
                        type="button"
                        onClick={() => void query.refetch()}
                    >
                        Retry loading budgets
                    </Button>
                </div>
            ) : (
                <p role="status" className="text-kumo-subtle text-sm">
                    Loading expense budgets…
                </p>
            )}
        </OptionalFields>
    );
}
