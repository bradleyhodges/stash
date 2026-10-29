"use client";

import { SelectField } from "../forms/select-field";
import { useOverviewFlow } from "./overview-provider";

export function FlowPeriodSelect() {
    const { period, setPeriod } = useOverviewFlow();

    return (
        <SelectField
            label="Cash-flow period"
            showLabel={false}
            value={period}
            onValueChange={setPeriod}
        >
            <option value="month">This month</option>
            <option value="last">Last month</option>
            <option value="90d">Last 90 days</option>
        </SelectField>
    );
}
