"use client";

import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type { ReactElement } from "react";
import { FlowSpending } from "./spent-on";
import { FlowTotals } from "./totals";

const SAMPLE_FLOW: CashFlow = {
    from: "2000-01-01",
    to: "2000-01-31",
    currency: "AUD",
    interval: "day",
    inflow: 5000,
    outflow: 2500,
    net: 2500,
    count: 25,
    sources: [],
    points: [],
    categories: [
        "Housing",
        "Groceries",
        "Utilities",
        "Transport",
        "Dining out",
    ].map((name) => ({ name, amount: 500, count: 5 })),
    coverage: {
        transfers: 0,
        ignored: 0,
        unavailable: 0,
        excludedCurrencies: [],
        excludedCurrencyCount: 0,
        latestObservation: null,
    },
};

/** Measure the actual totals and legend without loading the pie renderer for sample data. */
export const FlowSummary = (
    props: { flow: CashFlow } | { sample: true },
): ReactElement => {
    const flow = "flow" in props ? props.flow : SAMPLE_FLOW;

    return (
        <div className="grid items-start gap-6 lg:gap-10 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
            <FlowTotals flow={flow} />

            <FlowSpending flow={flow} measuring={"sample" in props} />
        </div>
    );
};
