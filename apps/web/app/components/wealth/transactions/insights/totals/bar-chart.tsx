"use client";

import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { useCallback, useState } from "react";
import { money } from "@/lib/wealth/format";
import type { FlowTotal, FlowTotalItem } from "./index";

export const TotalsBarChart = ({
    totals,
    currency,
}: {
    totals: FlowTotal[];
    currency: string;
}): JSX.Element => {
    const [hoveredItem, setHoveredItem] = useState<string | null>(null);
    const outflow = totals.find(
        (total) => total.id === "outflow",
    ) as FlowTotalItem;
    const net = totals.find((total) => total.id === "net") as FlowTotalItem;

    const handleHover = useCallback(
        (id: string, event: React.MouseEvent<HTMLDivElement | HTMLElement>) => {
            event.stopPropagation();
            setHoveredItem(id);
        },
        [],
    );

    const handleLeave = useCallback(
        (
            _id: string,
            event: React.MouseEvent<HTMLDivElement | HTMLElement>,
        ) => {
            event.stopPropagation();
            setHoveredItem(null);
        },
        [],
    );

    return (
        <div className="flex w-full flex-col gap-6 px-5 pt-6">
            <div
                skullet-block=""
                className={cn(
                    "group/bar relative w-full overflow-hidden rounded-full bg-green-600 p-0.75 dark:bg-emerald-600",
                    hoveredItem &&
                        hoveredItem !== "inflow" &&
                        "bg-green-600/50 dark:bg-emerald-600/50",
                )}
                data-active={hoveredItem || undefined}
            >
                <div className="flex flex-row items-center gap-0.75 rounded-full *:outline-[3px] *:outline-offset-0 *:outline-transparent *:outline-solid">
                    <i
                        className={cn(
                            "h-3 rounded-l-full rounded-r-lg bg-white transition-all duration-200",
                            "group-data-[active=inflow]/bar:opacity-0 group-data-[active=net]/bar:opacity-20",
                            "group-data-[active=outflow]/bar:outline-green-600 dark:group-data-[active=outflow]/bar:outline-emerald-600",
                        )}
                        style={{
                            width: `${outflow.percentage * 100}%`,
                        }}
                        onMouseEnter={(event) => handleHover("outflow", event)}
                        onMouseLeave={(event) => handleLeave("outflow", event)}
                        tabIndex={-1}
                        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: This is necessary for hover effects
                        role="button"
                    />
                    <i
                        className={cn(
                            "h-3 rounded-[50px_100px_100px_50px] bg-white/20 transition-all duration-200 dark:bg-gray-800/20",
                            "bg-[repeating-linear-gradient(45deg,#ffffff66_0px,#ffffff66_3px,#00823533_3px,#00823533_6px)]",
                            "group-data-[active=net]/bar:outline-green-600/20 dark:group-data-[active=net]/bar:outline-emerald-600/20",
                            "group-data-[active=inflow]/bar:opacity-0 group-data-[active=net]/bar:bg-[repeating-linear-gradient(45deg,#ffffff_0px,#ffffff_3px,var(--color-green-600)_3px,var(--color-green-600)_6px)] group-data-[active=outflow]/bar:opacity-50",
                        )}
                        style={{
                            width: `${net.percentage * 100}%`,
                        }}
                        onMouseEnter={(event) => handleHover("net", event)}
                        onMouseLeave={(event) => handleLeave("net", event)}
                        tabIndex={-1}
                        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: This is necessary for hover effects
                        role="button"
                    />
                </div>
            </div>

            <div
                className="flex flex-col gap-2.5 has-hover:*:opacity-50 data-active:*:opacity-50"
                data-active={hoveredItem || undefined}
            >
                <IncomePlanLegend
                    id={totals[0].id}
                    color="bg-green-600 dark:bg-green-600"
                    label={totals[0].label}
                    amount={totals[0].value}
                    currency={currency}
                    onHover={handleHover}
                    onLeave={handleLeave}
                    active={hoveredItem === totals[0].id}
                />
                <IncomePlanLegend
                    id={totals[1].id}
                    color="border-2 border-green-600 dark:border-green-600 bg-white"
                    label={totals[1].label}
                    amount={totals[1].value}
                    currency={currency}
                    onHover={handleHover}
                    onLeave={handleLeave}
                    active={hoveredItem === totals[1].id}
                />
                <IncomePlanLegend
                    id={totals[2].id}
                    color="bg-white/20 dark:bg-gray-800/20 bg-[repeating-linear-gradient(45deg,#ffffff66_0px,#ffffff66_3px,#00823533_3px,#00823533_6px)]"
                    label={totals[2].label}
                    amount={totals[2].value}
                    currency={currency}
                    onHover={handleHover}
                    onLeave={handleLeave}
                    active={hoveredItem === totals[2].id}
                />
            </div>
        </div>
    );
};

const IncomePlanLegend = ({
    id,
    color,
    label,
    amount,
    currency,
    onHover,
    onLeave,
    active,
}: {
    id: string;
    color: string;
    label: string;
    amount: number;
    currency: string;
    onHover: (id: string, event: React.MouseEvent<HTMLDivElement>) => void;
    onLeave: (id: string, event: React.MouseEvent<HTMLDivElement>) => void;
    active: boolean;
}) => {
    return (
        <div
            tabIndex={-1}
            role="button"
            className={cn(
                "flex cursor-pointer items-center justify-between gap-4 text-sm transition-all duration-200 hover:opacity-100!",
                active && "opacity-100!",
            )}
            onMouseEnter={(event) => onHover(id, event)}
            onMouseLeave={(event) => onLeave(id, event)}
        >
            <div className="flex items-center gap-2">
                <div className={cn("size-2.25 rounded-[3px]", color)} />
                <span className="truncate">{label}</span>
            </div>

            <span
                className={cn(
                    "truncate font-medium",
                    label === "Unallocated" ? "text-green-600" : "",
                )}
            >
                {money(amount, currency)}
            </span>
        </div>
    );
};
