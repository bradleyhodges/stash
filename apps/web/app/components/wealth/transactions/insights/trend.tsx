import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type { JSX } from "react";
import { FLOW_SERIES } from "@/lib/transactions/insight-colours";
import { CashFlowTrend } from "./charts";

/** Keep the period description and colour key visible while the trend loads. */
export const FlowTrend = ({ flow }: { flow: CashFlow }): JSX.Element => (
    <div className="min-w-0">
        <div className="mb-3 flex flex-wrap justify-between gap-3">
            <div>
                <h3 className="text-sm font-medium">In and out over time</h3>

                <p className="mt-1 text-sm text-kumo-subtle">
                    {flow.interval === "day"
                        ? "Daily"
                        : flow.interval === "week"
                          ? "Weekly · Monday start"
                          : "Monthly"}{" "}
                    totals · first and last periods may be partial
                </p>
            </div>

            <div className="flex gap-3 text-sm">
                {FLOW_SERIES.map(({ key, colour, label }) => (
                    <span key={key} className="flex items-center gap-1.5">
                        <i
                            className="size-2 rounded-full"
                            style={{ backgroundColor: colour }}
                        />

                        {label}
                    </span>
                ))}
            </div>
        </div>

        <CashFlowTrend flow={flow} />
    </div>
);
