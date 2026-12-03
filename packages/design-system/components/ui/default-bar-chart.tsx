"use client";

import { Badge } from "@repo/design-system/components/badge";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@repo/design-system/components/card";
import {
    ChartConfig,
    ChartContainer,
    ChartTooltip,
    ChartTooltipContent,
} from "@repo/design-system/components/chart";
import { IconTrendingUp } from "@tabler/icons-react";
import dynamic from "next/dynamic";

type LazyChartComponentProps = Record<string, unknown> & {
    children?: React.ReactNode;
};

const Bar = dynamic(async () => {
    const { Bar } = await import("recharts");
    return Bar as React.ComponentType<LazyChartComponentProps>;
});

const BarChart = dynamic(async () => {
    const { BarChart } = await import("recharts");
    return BarChart as React.ComponentType<LazyChartComponentProps>;
});

const XAxis = dynamic(async () => {
    const { XAxis } = await import("recharts");
    return XAxis as React.ComponentType<LazyChartComponentProps>;
});

const chartData = [
    { month: "January", desktop: 342 },
    { month: "February", desktop: 876 },
    { month: "March", desktop: 512 },
    { month: "April", desktop: 629 },
    { month: "May", desktop: 458 },
    { month: "June", desktop: 781 },
    { month: "July", desktop: 394 },
    { month: "August", desktop: 925 },
    { month: "September", desktop: 647 },
    { month: "October", desktop: 532 },
    { month: "November", desktop: 803 },
    { month: "December", desktop: 271 },
];

const chartConfig = {
    desktop: {
        label: "Desktop",
        color: "var(--chart-1)",
    },
} satisfies ChartConfig;

export function DefaultBarChart() {
    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    Bar Chart
                    <Badge
                        variant="outline"
                        className="ml-2 border-none bg-green-500/10 text-green-500"
                    >
                        <IconTrendingUp
                            aria-hidden="true"
                            className="h-4 w-4"
                        />
                        <span>5.2%</span>
                    </Badge>
                </CardTitle>
                <CardDescription>
                    {chartData[0].month} to {chartData.at(-1)?.month} 2025
                </CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={chartConfig}>
                    <BarChart accessibilityLayer data={chartData}>
                        <rect
                            x="0"
                            y="0"
                            width="100%"
                            height="85%"
                            fill="url(#default-pattern-dots)"
                        />
                        <defs>
                            <DottedBackgroundPattern />
                        </defs>
                        <XAxis
                            dataKey="month"
                            tickLine={false}
                            tickMargin={10}
                            axisLine={false}
                            tickFormatter={(value: string) => value.slice(0, 3)}
                        />
                        <ChartTooltip
                            cursor={false}
                            content={<ChartTooltipContent hideLabel />}
                        />
                        <Bar
                            dataKey="desktop"
                            fill="var(--color-desktop)"
                            radius={4}
                        />
                    </BarChart>
                </ChartContainer>
            </CardContent>
        </Card>
    );
}

const DottedBackgroundPattern = () => {
    return (
        <pattern
            id="default-pattern-dots"
            x="0"
            y="0"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
        >
            <circle
                className="text-muted dark:text-muted/40"
                cx="2"
                cy="2"
                r="1"
                fill="currentColor"
            />
        </pattern>
    );
};
