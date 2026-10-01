import type {
    EChartsOption,
    SetOptionOpts,
    TooltipComponentOption,
} from "echarts";
import type * as echarts from "echarts/core";
import {
    type Ref,
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
} from "react";
import { cn } from "../../utils/cn";
import { CHART_DARK_COLORS, CHART_LIGHT_COLORS } from "./Color";

/** Parameters passed to mouse event handlers on chart elements */
type EChartsMouseEventParams = {
    /** The type of component that triggered the event (e.g. "series", "markPoint") */
    componentType: string;
    /** Series type (e.g. "line", "bar") — present when componentType is "series" */
    seriesType?: string;
    /** Zero-based index of the series in the option.series array */
    seriesIndex?: number;
    /** Name of the series */
    seriesName?: string;
    /** Name of the data item */
    name?: string;
    /** Zero-based index of the data item within its series */
    dataIndex?: number;
    /** Raw data item value */
    data?: unknown;
    /** Sub-type of data (e.g. "node", "edge" for graph series) */
    dataType?: string;
    /** Numeric or array value of the data item */
    value?: number | unknown[];
    /** Resolved color of the series or data item */
    color?: string;
};

type EChartsEventParams = Record<string, unknown>;

/**
 * Tooltip options with the `formatter` property removed and replaced with
 * `dangerousHtmlFormatter` to make the security implications more explicit.
 */
export type SafeTooltipOption = Omit<TooltipComponentOption, "formatter"> & {
    /**
     * USE WITH CAUTION: Use this only for trusted HTML content.
     * When building tooltip HTML with user-provided data, always sanitize
     * the input to prevent XSS vulnerabilities. Recommended: use
     * `encodeHTML` from `echarts/format` to escape HTML special characters.
     */
    dangerousHtmlFormatter?: TooltipComponentOption["formatter"];
};

export type KumoChartOption = {
    [K in keyof EChartsOption]: K extends "tooltip"
        ? SafeTooltipOption | SafeTooltipOption[] | undefined
        : EChartsOption[K];
};

/**
 * ECharts event handlers that can be attached to a `Chart`.
 * Pass a subset via the `onEvents` prop; handlers are registered lazily and
 * cleaned up automatically when removed or when the chart is unmounted.
 */
export interface ChartEvents {
    // Mouse events — fired on chart elements (series, marks, etc.)
    click: (params: EChartsMouseEventParams) => void;
    dblclick: (params: EChartsMouseEventParams) => void;
    mousedown: (params: EChartsMouseEventParams) => void;
    mousemove: (params: EChartsMouseEventParams) => void;
    mouseup: (params: EChartsMouseEventParams) => void;
    mouseover: (params: EChartsMouseEventParams) => void;
    mouseout: (params: EChartsMouseEventParams) => void;
    /** Fired when the pointer leaves the chart canvas entirely */
    globalout: (params: EChartsEventParams) => void;
    contextmenu: (params: EChartsEventParams) => void;

    // Legend events
    /** Fired when any legend item's selected state changes */
    legendselectchanged: (params: {
        name: string;
        /** Map of series name → selected state for all legend items */
        selected: Record<string, boolean>;
    }) => void;
    legendselected: (params: EChartsEventParams) => void;
    legendunselected: (params: EChartsEventParams) => void;
    legendscroll: (params: EChartsEventParams) => void;

    // Data zoom / timeline events
    datazoom: (params: EChartsEventParams) => void;
    datarangeselected: (params: EChartsEventParams) => void;
    timelinechanged: (params: EChartsEventParams) => void;
    timelineplaychanged: (params: EChartsEventParams) => void;

    // Toolbox events
    restore: (params: EChartsEventParams) => void;
    dataviewchanged: (params: EChartsEventParams) => void;
    magictypechanged: (params: EChartsEventParams) => void;

    // Pie chart selection events
    pieselectchanged: (params: EChartsEventParams) => void;
    pieselected: (params: EChartsEventParams) => void;
    pieunselected: (params: EChartsEventParams) => void;

    // Map / geo selection events
    mapselectchanged: (params: EChartsEventParams) => void;
    mapselected: (params: EChartsEventParams) => void;
    mapunselected: (params: EChartsEventParams) => void;
    geoselectchanged: (params: EChartsEventParams) => void;
    geoselected: (params: EChartsEventParams) => void;
    geounselected: (params: EChartsEventParams) => void;

    axisareaselected: (params: EChartsEventParams) => void;

    // Brush / selection events
    brush: (params: EChartsEventParams) => void;
    brushselected: (params: EChartsEventParams) => void;
    /** Fired when the user finishes drawing a brush selection */
    brushend: (params: {
        areas: Array<{
            /** Coordinate range covered by the brush — interpretation depends on axis type */
            coordRange: unknown;
            brushType?: string;
            panelId?: string;
            range?: unknown;
        }>;
    }) => void;
}

/** Props for the low-level `Chart` wrapper around Apache ECharts */
export interface ChartProps {
    /**
     * The ECharts core instance imported by the consumer.
     * Passed in rather than imported directly so the consumer controls which
     * ECharts modules are bundled (tree-shaking).
     */
    echarts: typeof echarts;
    /** ECharts option object — passed through to `chart.setOption()` */
    options: KumoChartOption;
    /**
     * Additional options passed as the second argument to `chart.setOption()`.
     * Defaults to `{ notMerge: false, lazyUpdate: true }`.
     */
    optionUpdateBehavior?: SetOptionOpts;
    /** Additional CSS classes applied to the chart container `<div>` */
    className?: string;
    /**
     * When `true`, initialises ECharts with its built-in dark theme.
     * Changing this value after mount destroys and re-creates the chart instance.
     */
    isDarkMode?: boolean;
    /** Height of the chart container in pixels. Defaults to `350`. */
    height?: number;
    /** Subset of ECharts events to listen for. Handlers are bound/unbound reactively. */
    onEvents?: Partial<ChartEvents>;
}

const transformTooltip = (tooltipObj: SafeTooltipOption) => {
    const { dangerousHtmlFormatter, ...restOfTooltip } = tooltipObj;
    return {
        ...restOfTooltip,
        formatter: dangerousHtmlFormatter,
    };
};

const prepareChartOptions = (options: KumoChartOption): EChartsOption => {
    if (!options.tooltip) return options;

    return {
        ...options,
        tooltip: Array.isArray(options.tooltip)
            ? options.tooltip.map(transformTooltip)
            : transformTooltip(options.tooltip),
    };
};

/**
 * Chart — a low-level wrapper around [Apache ECharts](https://echarts.apache.org).
 *
 * Manages the ECharts instance lifecycle (init, option updates, event binding,
 * resize observation, and disposal). Exposes the raw `echarts.ECharts` instance
 * via `ref` for imperative access when needed.
 *
 * Prefer `TimeseriesChart` for time-series data; use this component when you
 * need full control over the ECharts option object.
 *
 * @example
 * ```tsx
 * import * as echarts from "echarts/core";
 * import { BarChart } from "echarts/charts";
 * import { GridComponent } from "echarts/components";
 * import { CanvasRenderer } from "echarts/renderers";
 *
 * echarts.use([BarChart, GridComponent, CanvasRenderer]);
 *
 * <Chart
 *   echarts={echarts}
 *   options={{ xAxis: { data: ["A", "B"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] }}
 * />
 * ```
 */
export const Chart = Object.assign(
    function Chart({
        echarts,
        options,
        optionUpdateBehavior,
        className,
        isDarkMode,
        height = 350,
        onEvents,
        ref,
    }: ChartProps & { ref?: Ref<echarts.ECharts> }) {
        // Ref to the container DOM node that ECharts renders into
        const elRef = useRef<HTMLDivElement | null>(null);
        // Ref to the active ECharts instance
        const chartRef = useRef<echarts.ECharts | null>(null);
        const [chartInstance, setChartInstance] =
            useState<echarts.ECharts | null>(null);
        // Keeps the latest onEvents object without triggering re-binding on every render
        const handlersRef = useRef<Partial<ChartEvents>>({});
        // Stable wrapper functions per event name — avoids creating new closures on re-render
        const wrappersRef = useRef<Record<string, (params: unknown) => void>>(
            {},
        );
        useImperativeHandle(ref, () => chartInstance as echarts.ECharts, [
            chartInstance,
        ]);

        // Init and cleanup
        useEffect(() => {
            if (!elRef.current) return;

            const chart = echarts.init(
                elRef.current,
                isDarkMode
                    ? "dark"
                    : {
                          color: isDarkMode
                              ? CHART_DARK_COLORS
                              : CHART_LIGHT_COLORS,
                      },
            );
            chartRef.current = chart;
            setChartInstance(chart);

            return () => {
                chartRef.current = null;
                setChartInstance(null);
                chart.dispose();
            };
        }, [echarts, isDarkMode]);

        // Update options
        useEffect(() => {
            const chart = chartRef.current;
            if (!chart) return;

            chart.setOption(prepareChartOptions(options), {
                notMerge: false,
                lazyUpdate: true,
                ...optionUpdateBehavior,
            });
        }, [isDarkMode, optionUpdateBehavior, options]);

        // Keep handlersRef in sync so wrapper closures always call the latest handler
        // without needing to re-bind listeners on every render
        useEffect(() => {
            handlersRef.current = onEvents ?? {};
        }, [onEvents]);

        // Reactively bind and unbind event listeners when onEvents changes.
        // Uses stable wrapper functions (wrappersRef) so the same function reference
        // is passed to both chart.on() and chart.off(), which ECharts requires.
        useEffect(() => {
            const chart = chartInstance;
            if (!chart) return;

            const nextBound = new Set<string>();

            for (const [event, handler] of Object.entries(onEvents ?? {})) {
                if (typeof handler !== "function") continue;
                nextBound.add(event);

                if (!wrappersRef.current[event]) {
                    wrappersRef.current[event] = (params: unknown) => {
                        const current = handlersRef.current as Record<
                            string,
                            ((p: unknown) => void) | undefined
                        >;
                        current[event]?.(params);
                    };
                }

                chart.on(event, wrappersRef.current[event]);
            }

            return () => {
                for (const event of nextBound) {
                    const wrapper = wrappersRef.current[event];
                    if (wrapper) {
                        chart.off(event, wrapper);
                    }
                }
            };
        }, [chartInstance, onEvents]);

        // Resize handling
        useEffect(() => {
            const chart = chartRef.current;
            const el = elRef.current;
            if (!chart || !el) return;

            // Flag to skip the very first trigger
            let isInitial = true;

            const ro = new ResizeObserver(() => {
                if (isInitial) {
                    isInitial = false;
                    return; // Skip the first resize to let the animation play
                }
                chart.resize();
            });

            ro.observe(el);

            return () => ro.disconnect();
        }, []);

        return (
            <div
                ref={elRef}
                className={cn("w-full", className)}
                style={{ height }}
                tabIndex={options.aria?.enabled ? 0 : undefined}
                role={options.aria?.enabled ? "img" : undefined}
            />
        );
    },
    { displayName: "Chart" },
);
