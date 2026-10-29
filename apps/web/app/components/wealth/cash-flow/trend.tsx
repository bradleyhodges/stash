import type { CashFlow } from "@repo/database/transactions/cash-flow";

import { CashFlowTrend } from "./charts";

export function FlowTrend({ flow }: { flow: CashFlow }) {
    return (
        <div className="min-w-0">
            <div className="mb-3 flex flex-wrap justify-between gap-3">
                <div>
                    <h3 className="text-sm font-medium">
                        In and out over time
                    </h3>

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
                    <span>
                        <i className="mr-1.5 inline-block size-2 rounded-sm bg-teal-600" />
                        In
                    </span>
                    <span>
                        <i className="mr-1.5 inline-block size-2 rounded-sm bg-gray-400" />
                        Out
                    </span>
                </div>
            </div>

            <CashFlowTrend flow={flow} />
        </div>
    );
}
