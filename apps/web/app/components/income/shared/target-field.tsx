"use client";

import type { ReactElement } from "react";
import { useState } from "react";
import type { IncomeState, IncomeTarget } from "@/lib/income/types";
import { SelectField } from "../../wealth/forms/select-field";
import { targetValue } from "./target";

/** Maps the available employment and rental records into attribution targets. */
export const TargetField = ({
    state,
    target,
    targetName,
    manual = false,
}: {
    state: IncomeState;
    target?: IncomeTarget | null;
    targetName?: string | null;
    manual?: boolean;
}): ReactElement => {
    const [selected, setSelected] = useState(() => targetValue(target));

    return (
        <SelectField
            label="Attribute to"
            name="target"
            required
            value={selected}
            onValueChange={(value) => setSelected(value)}
        >
            <option value="" disabled>
                Choose an income source
            </option>

            {target &&
                "id" in target &&
                !(
                    target.type === "employment"
                        ? state.employments
                        : state.rentals
                ).some((row) => row.id === target.id) && (
                    <option value={targetValue(target)}>
                        {targetName || "Current income source"}
                    </option>
                )}

            <optgroup label="Employment">
                {state.employments.map((row) => (
                    <option key={row.id} value={`employment:${row.id}`}>
                        {row.employerName ?? "Employment"}
                    </option>
                ))}
            </optgroup>

            <optgroup label="Rental income">
                {state.rentals.map((row) => (
                    <option key={row.id} value={`rental:${row.id}`}>
                        {row.name} · {row.propertyName}
                    </option>
                ))}
            </optgroup>

            <option value="transfer">Transfer — exclude from income</option>

            {manual && <option value="ignore">Ignore this receipt</option>}
        </SelectField>
    );
};
