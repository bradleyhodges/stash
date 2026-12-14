import type { CashFlow } from "@repo/database/transactions/cash-flow";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowDownLeft,
    IconArrowUpRight,
    IconPigMoney,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { flowExclusions } from "../coverage";
import { TotalsBarChart } from "./bar-chart";

/** Use the same responsive totals and allocation bar for the sample and live report. */
export const FlowTotals = ({ flow }: { flow: CashFlow }): JSX.Element => {
    // The allocation track represents one income total. A shortfall already has its own figure
    const showAllocation = flow.inflow > 0 && flow.net >= 0;
    const totals: FlowTotal[] = [
        {
            id: "inflow",
            label: "Money in",
            value: flow.inflow,
            colour: "text-green-700 dark:text-emerald-400",
            icon: IconArrowDownLeft,
            percentage: 0,
        },
        {
            id: "outflow",
            label: "Money out",
            value: flow.outflow,
            colour: "text-foreground",
            detail: "Spending · transfers excluded",
            percentage: showAllocation ? flow.outflow / flow.inflow : 0,
            icon: IconArrowUpRight,
        },
        {
            id: "net",
            label: flow.net < 0 ? "Cash-flow shortfall" : "Cash-flow surplus",
            value: Math.abs(flow.net),
            colour:
                flow.net < 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-primary dark:text-blue-300",
            detail:
                flow.net < 0
                    ? "Outgoings exceeded incoming funds"
                    : "Incoming funds less outgoings",
            percentage: showAllocation ? flow.net / flow.inflow : 0,
            icon: IconPigMoney,
        },
    ];

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-kumo-line bg-kumo-base">
                <dl className="grid grid-cols-1 divide-y divide-kumo-line border-b border-kumo-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    {totals.map((item) => {
                        const IconComponent = item.icon;

                        return (
                            <div
                                key={item.label}
                                className="flex flex-col gap-1 p-5 py-6 sm:px-6"
                            >
                                <dt className="-mt-0.5 flex flex-row items-center justify-between gap-4 text-sm font-medium text-kumo-subtle">
                                    {item.label}

                                    <IconComponent
                                        className="size-4.5 opacity-50 sm:-mt-2 sm:-mr-1"
                                        stroke={item.id === "net" ? 2 : 2.3}
                                        aria-hidden={true}
                                    />
                                </dt>

                                <dd
                                    className={cn(
                                        "font-flex text-2xl font-semibold",
                                        item.colour,
                                    )}
                                >
                                    {money(item.value, flow.currency)}
                                </dd>
                            </div>
                        );
                    })}
                </dl>

                {showAllocation && (
                    <TotalsBarChart totals={totals} currency={flow.currency} />
                )}

                <p className="mt-4 px-4 pb-3 text-xxs tracking-normal text-kumo-subtle">
                    Based on {flow.count.toLocaleString()} transactions from{" "}
                    {dateLabel(flow.from)} – {dateLabel(flow.to)}.{" "}
                    {flowExclusions(flow.coverage)}
                </p>
            </div>
        </div>
    );
};

type FlowTotalBase = {
    label: string;
    value: number;
    colour: string;
    icon: React.ElementType;
    detail?: string;
};

type FlowTotalInflow = FlowTotalBase & {
    id: "inflow";
    percentage?: never;
};

export type FlowTotalItem = FlowTotalBase & {
    id: string;
    percentage: number;
};

export type FlowTotal = FlowTotalInflow | FlowTotalItem;
