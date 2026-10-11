import type { CashFlow } from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { dateLabel, money } from "@/lib/wealth/format";
import { CashFlowTrend } from "./charts";

export function FlowTrend({ flow }: { flow: CashFlow }) {
    return (
        <div className="min-w-0">
            <div className="mb-3 flex flex-wrap justify-between gap-3">
                <div>
                    <h3 className="font-medium text-sm">
                        In and out over time
                    </h3>
                    <p className="mt-1 text-kumo-subtle text-sm">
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
                        <i className="mr-1.5 inline-block size-2 rounded-sm bg-[#114df7]" />
                        Out
                    </span>
                </div>
            </div>
            <CashFlowTrend flow={flow} />
            <Collapsible className="mt-3 text-sm">
                <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left text-kumo-subtle focus-visible:outline-2 focus-visible:outline-primary">
                    View period totals
                </CollapsibleTrigger>
                <CollapsibleContent keepMounted>
                    <div className="mt-3 max-h-64 overflow-auto">
                        <table className="w-full min-w-[480px] text-left tabular-nums [&_td]:px-2 [&_th]:px-2">
                            <thead>
                                <tr>
                                    <th className="py-2">Period</th>
                                    <th className="text-right">In</th>
                                    <th className="text-right">Out</th>
                                    <th className="text-right">Net</th>
                                </tr>
                            </thead>
                            <tbody>
                                {flow.points.map((point) => (
                                    <tr
                                        key={point.date}
                                        className="border-kumo-line border-t"
                                    >
                                        <td className="py-2">
                                            {dateLabel(point.date)}
                                            {point.end !== point.date
                                                ? ` – ${dateLabel(point.end)}`
                                                : ""}
                                        </td>
                                        <td className="text-right">
                                            {money(point.inflow)}
                                        </td>
                                        <td className="text-right">
                                            {money(point.outflow)}
                                        </td>
                                        <td className="text-right">
                                            {money(point.net)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CollapsibleContent>
            </Collapsible>
        </div>
    );
}
