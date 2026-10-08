"use client";

import {
    ActiveDot,
    Area,
    type AreaProps,
    EvilAreaChart,
    Tooltip,
} from "@repo/design-system/components/evilcharts/charts/area-chart";
import type { ChartConfig } from "@repo/design-system/components/evilcharts/ui/chart";
import { cn } from "@repo/design-system/lib/utils";
import { MoveRightIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { cache } from "react";

const currentPeriodProvisionedUsers = 38;
const previousPeriodProvisionedUsers = 30;
const data = [
    { date: "2026-01-01", total: 245 },
    { date: "2026-01-02", total: 876 },
    { date: "2026-01-03", total: 512 },
    { date: "2026-01-04", total: 629 },
    { date: "2026-01-05", total: 458 },
    { date: "2026-01-06", total: 781 },
    { date: "2026-01-07", total: 394 },
    { date: "2026-01-08", total: 925 },
    { date: "2026-01-09", total: 647 },
    { date: "2026-01-10", total: 532 },
    { date: "2026-01-11", total: 803 },
];

const chartConfig = {
    total: {
        label: "Total",
        colors: {
            light: ["oklch(62.7% 0.194 149.214)"],
            dark: ["#005bf0"],
        },
    },
} satisfies ChartConfig;

// Unique id for the custom fill gradient. Referenced by the <Area /> below via
// its `areaProps.fill` escape hatch so this chart gets a far more saturated
// top-to-bottom fade than the design-system `gradient` variant's faint default.
const FILL_GRADIENT_ID = "provisioned-area-fill";

/**
 * Vertical fill gradient that fades from the trend colour at the top (the high
 * areas / peaks) down to transparent at the baseline. `stopColor` reuses the
 * chart's own `--color-total-0` CSS variable, so it stays theme-aware (green in
 * light, blue in dark) and always matches the stroke.
 */
const AreaFillGradient = () => (
    <defs>
        <linearGradient id={FILL_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop
                offset="0%"
                stopColor="var(--color-total-0)"
                stopOpacity={0.5}
            />
            <stop
                offset="100%"
                stopColor="var(--color-total-0)"
                stopOpacity={0}
            />
        </linearGradient>
    </defs>
);

export const ThirtyDayTrend = cache(
    async ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
        const percentageChange =
            ((currentPeriodProvisionedUsers - previousPeriodProvisionedUsers) /
                previousPeriodProvisionedUsers) *
            100;
        const trendDirection =
            Math.round(percentageChange) > 0
                ? "up"
                : Math.round(percentageChange) === 0
                  ? "flat"
                  : "down";
        const TrendIcon =
            trendDirection === "up"
                ? TrendingUpIcon
                : trendDirection === "flat"
                  ? MoveRightIcon
                  : TrendingDownIcon;

        return (
            <div className={cn("box p-6", className)} {...props}>
                <h2 className="font-medium text-base text-kumo-subtle leading-none">
                    Users Provisioned
                </h2>
                <p className="mt-1 font-bold text-4xl">
                    {currentPeriodProvisionedUsers}
                </p>

                <div className="mt-12 flex items-center gap-1 text-base leading-6">
                    <p
                        className={cn(
                            "flex items-center gap-1.5",
                            trendDirection === "up"
                                ? "text-green-600"
                                : trendDirection === "flat"
                                  ? "text-black"
                                  : "text-red-600",
                        )}
                    >
                        <TrendIcon className="size-4" />
                        <span className="font-bold">
                            {percentageChange.toFixed(0)}%
                        </span>
                    </p>
                    <span className="text-gray-500">vs last month</span>
                </div>

                <EvilAreaChart
                    data={data}
                    config={chartConfig}
                    className="pointer-events-none mt-4 -mb-4 h-18 w-full"
                    stackType="default"
                    curveType="natural"
                >
                    <Tooltip />
                    <AreaFillGradient />
                    <Area
                        dataKey="total"
                        variant="gradient"
                        strokeVariant="solid"
                        areaProps={
                            {
                                strokeWidth: 2.5,
                                fill: `url(#${FILL_GRADIENT_ID})`,
                            } as unknown as AreaProps
                        }
                    >
                        <ActiveDot variant="default" />
                    </Area>
                </EvilAreaChart>
            </div>
        );
    },
);
