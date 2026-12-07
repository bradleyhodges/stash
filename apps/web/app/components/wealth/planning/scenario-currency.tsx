"use client";

import type { JSX } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";

/** Identify the scenario's fixed unit, including when the installation default changes. */
export const ScenarioCurrency = ({
    currency,
}: {
    currency: string;
}): JSX.Element => {
    const { currency: reportingCurrency } = useInstanceIdentity();

    return (
        <p className="text-sm text-kumo-subtle">
            Scenario currency: {currency}. Amounts are not converted.
            {reportingCurrency !== currency &&
                ` The reporting currency is now ${reportingCurrency}. Reopen Planning to start a new scenario in that currency.`}
        </p>
    );
};
