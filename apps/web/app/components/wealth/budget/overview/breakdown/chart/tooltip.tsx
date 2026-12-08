// The budget breakdown loads this ring through its existing next/dynamic boundary.
// react-doctor-disable-next-line prefer-dynamic-import
import type { TooltipComponentFormatterCallbackParams } from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { formatCurrency } from "@/app/utils/formatCurrency";

export const BudgetBreakdownChartTooltip = ({
    params,
    labelMap,
}: {
    params: TooltipComponentFormatterCallbackParams;
    labelMap: Record<string, string>;
}) =>
    renderToString(
        <BudgetBreakdownChartTooltipComponent
            params={params}
            labelMap={labelMap}
        />,
    );

/**
 * The tooltip component for the budget breakdown chart.
 *
 * @param params - The tooltip component formatter callback params.
 * @returns The tooltip component.
 */
const BudgetBreakdownChartTooltipComponent = ({
    params,
    labelMap,
}: {
    params: TooltipComponentFormatterCallbackParams;
    labelMap: Record<string, string>;
}): ReactNode => {
    const items = Array.isArray(params) ? params : [params];

    return (
        <div className="z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-2 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
            {items.map((item) => (
                <div
                    key={item.seriesName + item.name}
                    className="flex items-center justify-between gap-4"
                >
                    <span className="flex items-center gap-1.5">
                        <span
                            className="inline-block size-2.5 rounded-full bg-gray-100 dark:bg-gray-900"
                            style={{
                                backgroundColor: item.color?.toString(),
                            }}
                        />

                        <span className="leading-none">
                            {labelMap[item.name]}
                        </span>
                    </span>

                    <span className="leading-none font-semibold tabular-nums">
                        {formatCurrency(Number(item.value), 2)}
                    </span>
                </div>
            ))}
        </div>
    );
};
