"use client";

import {
    type ChartConfig,
    ChartStyle,
    getColorsCount,
} from "@repo/design-system/components/evilcharts/ui/chart";
import { cn } from "@repo/design-system/lib/utils";
import {
    domAnimation,
    LazyMotion,
    type MotionValue,
    useMotionValue,
    useMotionValueEvent,
    useSpring,
    useTransform,
} from "motion/react";
import * as m from "motion/react-m";
import * as React from "react";
import { useCallback } from "react";
import type { AreaProps as RechartsAreaProps } from "recharts";

import { useRecharts } from "./recharts-loader";

// ─── Types ──────────────────────────────────────────────────────────────────

type EvilBrushVariant = "line" | "area" | "bar";
type CurveType = RechartsAreaProps<Record<string, unknown>, unknown>["type"];

interface EvilBrushRange {
    startIndex: number;
    endIndex: number;
}

interface EvilBrushProps {
    /** Full dataset – always rendered in the miniature chart */
    data: Record<string, unknown>[];
    /** Chart config with colour definitions */
    chartConfig: ChartConfig;
    /** Data keys to plot (default: all keys from chartConfig) */
    dataKeys?: string[];
    /** X-axis data key – used for handle labels */
    xDataKey?: string;
    /** Visual variant of the mini chart */
    variant?: EvilBrushVariant;
    /** Pixel height of the brush */
    height?: number;
    /** Extra className */
    className?: string;
    /** Whether areas/bars should be stacked in the mini chart */
    stacked?: boolean;
    /** Stroke variant for line / area strokes in the mini chart */
    strokeVariant?: "solid" | "dashed" | "animated-dashed";
    /** Whether to connect null data points in line / area variants */
    connectNulls?: boolean;
    /** Radius for bar corners in the bar variant */
    barRadius?: number;

    // ── Controlled mode ──────────────────────────────────────────────────
    /** Controlled start index */
    startIndex?: number;
    /** Controlled end index */
    endIndex?: number;

    // ── Uncontrolled mode ────────────────────────────────────────────────
    /** Initial start index (uncontrolled) */
    defaultStartIndex?: number;
    /** Initial end index (uncontrolled) */
    defaultEndIndex?: number;

    /** Fired whenever the visible range changes */
    onChange?: (range: EvilBrushRange) => void;
    /** Format the handle label from the xDataKey value */
    formatLabel?: (value: unknown, index: number) => string;
    /** Curve type for line / area variants */
    curveType?: CurveType;
    /** Minimum number of data points that must remain selected */
    minSpan?: number;
    /** Whether to render labels on the handles */
    showLabels?: boolean;
    /** Skip rendering own ChartStyle (when inside a ChartContainer that already provides CSS vars) */
    skipStyle?: boolean;
}

// ─── Spring config ──────────────────────────────────────────────────────────

const SPRING_CONFIG = { stiffness: 300, damping: 35, mass: 0.8 };

function getMaxIndex(totalPoints: number) {
    return Math.max(0, totalPoints - 1);
}

function clampRangeToData(
    range: EvilBrushRange,
    totalPoints: number,
): EvilBrushRange {
    const maxIndex = getMaxIndex(totalPoints);

    return {
        startIndex: Math.max(0, Math.min(range.startIndex, maxIndex)),
        endIndex: Math.max(0, Math.min(range.endIndex, maxIndex)),
    };
}

// ─── Pointer-capture drag hook ──────────────────────────────────────────────
// Replaces raw addEventListener with the modern Pointer Events API.
// setPointerCapture routes all pointer events to the originating element,
// so we get mouse + touch + pen support with zero global listeners.

type DragType = "left" | "right" | "middle";

interface DragState {
    pointerId: number;
    type: DragType;
    originX: number;
    originRange: EvilBrushRange;
}

/** Track one captured pointer until it releases or the browser cancels capture. */
const useBrushDrag = ({
    range,
    totalPoints,
    containerRef,
    commit,
    onDragStart,
}: {
    range: EvilBrushRange;
    totalPoints: number;
    containerRef: React.RefObject<HTMLDivElement | null>;
    commit: (next: EvilBrushRange, mode?: DragType) => void;
    onDragStart?: (range: EvilBrushRange) => void;
}) => {
    const dragRef = React.useRef<DragState | null>(null);
    const [isDragging, setIsDragging] = React.useState(false);

    const toIndexDelta = useCallback(
        (px: number) => {
            if (!containerRef.current || totalPoints <= 1) return 0;

            return Math.round(
                (px / containerRef.current.getBoundingClientRect().width) *
                    (totalPoints - 1),
            );
        },
        [totalPoints, containerRef],
    );

    const onPointerDown = useCallback(
        (e: React.PointerEvent, type: DragType) => {
            if (dragRef.current) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            const originRange = { ...range };
            onDragStart?.(originRange);
            dragRef.current = {
                pointerId: e.pointerId,
                type,
                originX: e.clientX,
                originRange,
            };
            setIsDragging(true);
        },
        [range, onDragStart],
    );

    const onPointerMove = useCallback(
        (e: React.PointerEvent) => {
            const d = dragRef.current;
            if (!d || d.pointerId !== e.pointerId) return;

            const delta = toIndexDelta(e.clientX - d.originX);
            const { type, originRange: o } = d;

            if (type === "left") {
                commit(
                    { startIndex: o.startIndex + delta, endIndex: o.endIndex },
                    "left",
                );
            } else if (type === "right") {
                commit(
                    { startIndex: o.startIndex, endIndex: o.endIndex + delta },
                    "right",
                );
            } else {
                const span = o.endIndex - o.startIndex;
                let s = o.startIndex + delta;
                let e2 = s + span;
                if (s < 0) {
                    s = 0;
                    e2 = span;
                }
                if (e2 > totalPoints - 1) {
                    e2 = totalPoints - 1;
                    s = Math.max(0, e2 - span);
                }
                commit({ startIndex: s, endIndex: e2 }, "middle");
            }
        },
        [toIndexDelta, totalPoints, commit],
    );

    const endDrag = useCallback((e: React.PointerEvent) => {
        if (dragRef.current?.pointerId !== e.pointerId) return;

        dragRef.current = null;
        setIsDragging(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
    }, []);

    // Either cancellation or loss of capture ends the same drag as pointerup.
    const bind = useCallback(
        (type: DragType) => ({
            onPointerDown: (e: React.PointerEvent) => onPointerDown(e, type),
            onPointerMove,
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
            onLostPointerCapture: endDrag,
        }),
        [onPointerDown, onPointerMove, endDrag],
    );

    return { isDragging, bind };
};

// ─── EvilBrush ────────────────────────────────────────────────────────────

function EvilBrush(props: EvilBrushProps) {
    return (
        <React.Suspense
            fallback={
                <div
                    className={cn("relative w-full", props.className)}
                    style={{ height: props.height ?? 56 }}
                />
            }
        >
            <EvilBrushContent {...props} />
        </React.Suspense>
    );
}

function EvilBrushContent({
    data,
    chartConfig,
    dataKeys,
    xDataKey,
    variant = "area",
    height = 56,
    className,
    stacked = false,
    strokeVariant = "solid",
    connectNulls = false,
    barRadius,
    startIndex: controlledStart,
    endIndex: controlledEnd,
    defaultStartIndex = 0,
    defaultEndIndex,
    onChange,
    formatLabel,
    curveType = "monotone",
    minSpan = 2,
    showLabels = true,
    skipStyle = false,
}: EvilBrushProps) {
    const containerRef = React.useRef<HTMLDivElement>(null);
    const keys = React.useMemo(
        () => dataKeys ?? Object.keys(chartConfig),
        [dataKeys, chartConfig],
    );
    const totalPoints = data.length;
    const chartId = React.useId().replace(/:/g, "");

    // ── Controlled vs uncontrolled ──────────────────────────────────────────

    const isControlled =
        controlledStart !== undefined && controlledEnd !== undefined;

    const [internalRange, setInternalRange] = React.useState<EvilBrushRange>(
        () =>
            clampRangeToData(
                {
                    startIndex: controlledStart ?? defaultStartIndex,
                    endIndex:
                        controlledEnd ??
                        defaultEndIndex ??
                        getMaxIndex(totalPoints),
                },
                totalPoints,
            ),
    );

    // Track the last committed range to avoid duplicate updates when small
    // mouse movements don't produce index changes (e.g., at boundaries)
    const lastCommittedRef = React.useRef<EvilBrushRange>(internalRange);

    // ── Clamping & committing ───────────────────────────────────────────────

    const clampRange = useCallback(
        (range: EvilBrushRange, mode?: DragType): EvilBrushRange => {
            let { startIndex, endIndex } = range;
            const maxIndex = Math.max(0, totalPoints - 1);

            startIndex = Math.max(0, Math.min(startIndex, maxIndex));
            endIndex = Math.max(0, Math.min(endIndex, maxIndex));

            if (mode === "left") {
                const maxStart = Math.max(0, endIndex - minSpan);
                startIndex = Math.min(startIndex, maxStart);

                return { startIndex, endIndex };
            }

            if (mode === "right") {
                const minEnd = Math.min(maxIndex, startIndex + minSpan);
                endIndex = Math.max(endIndex, minEnd);

                return { startIndex, endIndex };
            }

            if (endIndex - startIndex < minSpan) {
                endIndex = Math.min(startIndex + minSpan, maxIndex);
                if (endIndex - startIndex < minSpan) {
                    startIndex = Math.max(0, endIndex - minSpan);
                }
            }

            return { startIndex, endIndex };
        },
        [totalPoints, minSpan],
    );

    const commit = useCallback(
        (next: EvilBrushRange, mode?: DragType) => {
            const clamped = clampRange(next, mode);
            const last = lastCommittedRef.current;

            // Only update if the range has actually changed — avoids unnecessary
            // re-renders when the brush is at a boundary and small mouse movements
            // don't produce index changes
            if (
                last.startIndex === clamped.startIndex &&
                last.endIndex === clamped.endIndex
            ) {
                return;
            }

            lastCommittedRef.current = clamped;
            setInternalRange(clamped);
            // Defer the parent callback — chart re-render happens at lower priority,
            // React can skip intermediate frames during fast drags
            React.startTransition(() => {
                onChange?.(clamped);
            });
        },
        [clampRange, onChange],
    );

    const adjustedInternalRange = React.useMemo(
        () => clampRange(internalRange),
        [clampRange, internalRange],
    );

    const controlledRange = React.useMemo<EvilBrushRange | null>(() => {
        if (controlledStart === undefined || controlledEnd === undefined) {
            return null;
        }

        return clampRange({
            startIndex: controlledStart,
            endIndex: controlledEnd,
        });
    }, [controlledStart, controlledEnd, clampRange]);

    const rangeForDragStart = controlledRange ?? adjustedInternalRange;

    const syncInternalRange = useCallback((nextRange: EvilBrushRange) => {
        lastCommittedRef.current = nextRange;
        setInternalRange(nextRange);
    }, []);

    // ── Drag ────────────────────────────────────────────────────────────────

    const { isDragging, bind } = useBrushDrag({
        range: rangeForDragStart,
        totalPoints,
        containerRef,
        commit,
        onDragStart: isControlled ? syncInternalRange : undefined,
    });

    const range =
        isControlled && !isDragging && controlledRange
            ? controlledRange
            : adjustedInternalRange;

    // ── Computed positions (%) ──────────────────────────────────────────────

    const leftPct =
        totalPoints > 1 ? (range.startIndex / (totalPoints - 1)) * 100 : 0;
    const rightPct =
        totalPoints > 1 ? (range.endIndex / (totalPoints - 1)) * 100 : 100;

    // Drive all moving brush UI from the same springed edge values.
    const leftTarget = useMotionValue(leftPct);
    const rightTarget = useMotionValue(rightPct);
    React.useEffect(() => {
        leftTarget.set(leftPct);
        rightTarget.set(rightPct);
    }, [leftPct, rightPct, leftTarget, rightTarget]);

    const leftSpring = useSpring(leftTarget, SPRING_CONFIG);
    const rightSpring = useSpring(rightTarget, SPRING_CONFIG);
    const leftPosition = useTransform(leftSpring, (v) => `${v}%`);
    const rightPosition = useTransform(rightSpring, (v) => `${v}%`);
    const leftOverlayWidth = useTransform(leftSpring, (v) => `${v}%`);
    const rightOverlayWidth = useTransform(
        rightSpring,
        (v) => `${Math.max(0, 100 - v)}%`,
    );
    const selectedWidth = useMotionValue(`${Math.max(0, rightPct - leftPct)}%`);

    const updateSelectedWidth = useCallback(() => {
        selectedWidth.set(
            `${Math.max(0, rightSpring.get() - leftSpring.get())}%`,
        );
    }, [leftSpring, rightSpring, selectedWidth]);

    useMotionValueEvent(leftSpring, "change", updateSelectedWidth);
    useMotionValueEvent(rightSpring, "change", updateSelectedWidth);

    const getLabel = useCallback(
        (idx: number) => {
            if (!xDataKey) return String(idx);
            const v = data[idx]?.[xDataKey];

            return formatLabel ? formatLabel(v, idx) : String(v ?? idx);
        },
        [data, xDataKey, formatLabel],
    );

    // ── Render ──────────────────────────────────────────────────────────────

    if (totalPoints === 0) return null;

    return (
        <LazyMotion features={domAnimation}>
            <div
                ref={containerRef}
                data-chart={skipStyle ? undefined : chartId}
                className={cn("group relative select-none", className)}
                style={{ height }}
            >
                {!skipStyle && <ChartStyle id={chartId} config={chartConfig} />}

                {/* Mini chart – always shows all data */}
                <div className="absolute inset-0 overflow-hidden rounded-md">
                    <MiniChart
                        data={data}
                        keys={keys}
                        chartConfig={chartConfig}
                        variant={variant}
                        curveType={curveType}
                        chartId={chartId}
                        stacked={stacked}
                        strokeVariant={
                            strokeVariant === "animated-dashed"
                                ? "dashed"
                                : strokeVariant
                        }
                        connectNulls={connectNulls}
                        barRadius={barRadius}
                    />
                </div>

                {/* Dim overlay – left */}
                <m.div
                    className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-background/70 backdrop-blur-[2px]"
                    style={{ width: leftOverlayWidth }}
                />
                {/* Dim overlay – right */}
                <m.div
                    className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-background/70 backdrop-blur-[2px]"
                    style={{ width: rightOverlayWidth }}
                />

                {/* Selected region – draggable to pan */}
                <m.div
                    className="absolute inset-y-0 cursor-grab touch-none rounded-sm border active:cursor-grabbing"
                    style={{ left: leftPosition, width: selectedWidth }}
                    {...bind("middle")}
                />

                {/* Left handle */}
                <BrushHandle
                    side="left"
                    position={leftPosition}
                    label={showLabels ? getLabel(range.startIndex) : undefined}
                    bind={bind("left")}
                />

                {/* Right handle */}
                <BrushHandle
                    side="right"
                    position={rightPosition}
                    label={showLabels ? getLabel(range.endIndex) : undefined}
                    bind={bind("right")}
                />
            </div>
        </LazyMotion>
    );
}

// ─── Brush Handle ───────────────────────────────────────────────────────────

function BrushHandle({
    side,
    position,
    label,
    bind,
}: {
    side: "left" | "right";
    position: MotionValue<string>;
    label?: string;
    bind: ReturnType<ReturnType<typeof useBrushDrag>["bind"]>;
}) {
    const isLeft = side === "left";

    return (
        <m.div className="absolute inset-y-0 z-10" style={{ left: position }}>
            <div
                className={cn(
                    "group absolute inset-y-0 flex w-3 cursor-ew-resize touch-none items-center justify-center after:absolute after:inset-y-0 after:-left-4 after:w-11 after:content-['']",
                    isLeft ? "" : "-translate-x-full",
                )}
                {...bind}
            >
                <div
                    className={cn(
                        "relative flex h-4 w-1.5 items-center justify-center rounded-md bg-muted-foreground transition-colors group-hover:bg-foreground",
                        isLeft ? "left-[-5.5px]" : "right-[-5.5px]",
                    )}
                >
                    <div className="flex flex-col gap-0.5">
                        <div className="h-0.5 w-0.5 rounded-full bg-background/70" />
                        <div className="h-0.5 w-0.5 rounded-full bg-background/70" />
                        <div className="h-0.5 w-0.5 rounded-full bg-background/70" />
                    </div>
                </div>
            </div>

            {label && (
                <div
                    className={cn(
                        "pointer-events-none absolute -bottom-3 -translate-y-1/2 rounded-[3px] bg-foreground px-1 py-px text-[8px] leading-tight font-medium whitespace-nowrap text-background opacity-0 group-hover:opacity-100",
                        isLeft ? "left-1.5" : "right-1.5",
                    )}
                >
                    {label}
                </div>
            )}
        </m.div>
    );
}

// ─── Mini Chart ─────────────────────────────────────────────────────────────

function MiniChart({
    data,
    keys,
    chartConfig,
    variant,
    curveType,
    chartId,
    stacked,
    strokeVariant = "solid",
    connectNulls = false,
    barRadius,
}: {
    data: Record<string, unknown>[];
    keys: string[];
    chartConfig: ChartConfig;
    variant: EvilBrushVariant;
    curveType: CurveType;
    chartId: string;
    stacked: boolean;
    strokeVariant?: "solid" | "dashed" | "animated-dashed";
    connectNulls?: boolean;
    barRadius?: number;
}) {
    const {
        Area,
        AreaChart,
        Bar,
        BarChart,
        Line,
        LineChart,
        ResponsiveContainer,
    } = useRecharts();
    const gradients = React.useMemo(() => {
        const selectedKeys = new Set(keys);

        return Object.entries(chartConfig).flatMap(([dataKey, config]) => {
            if (!selectedKeys.has(dataKey)) {
                return [];
            }

            return {
                dataKey,
                colorsCount: getColorsCount(config),
            };
        });
    }, [chartConfig, keys]);

    const dashArray =
        strokeVariant === "dashed" || strokeVariant === "animated-dashed"
            ? "4 4"
            : undefined;

    const defsContent = (
        <>
            {/* Vertical fade gradient for area fill mask */}
            {variant === "area" && (
                <linearGradient
                    id={`${chartId}-zm-vertical-fade`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                >
                    <stop offset="0%" stopColor="white" stopOpacity={0.15} />
                    <stop offset="100%" stopColor="white" stopOpacity={0} />
                </linearGradient>
            )}
            {gradients.map(({ dataKey, colorsCount }) => {
                const colorStops =
                    colorsCount === 1 ? (
                        <>
                            <stop
                                offset="0%"
                                stopColor={`var(--color-${dataKey}-0)`}
                            />
                            <stop
                                offset="100%"
                                stopColor={`var(--color-${dataKey}-0)`}
                            />
                        </>
                    ) : (
                        Array.from({ length: colorsCount }, (_, i) => {
                            const offset = `${(i / (colorsCount - 1)) * 100}%`;

                            return (
                                <stop
                                    key={`${dataKey}-${offset}`}
                                    offset={offset}
                                    stopColor={`var(--color-${dataKey}-${i}, var(--color-${dataKey}-0))`}
                                />
                            );
                        })
                    );

                return (
                    <React.Fragment key={dataKey}>
                        {/* Vertical color gradient (stroke + bar fill) */}
                        <linearGradient
                            id={`${chartId}-zm-${dataKey}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            {colorStops}
                        </linearGradient>

                        {/* Area fill: color gradient masked with vertical fade */}
                        {variant === "area" && (
                            <>
                                <mask id={`${chartId}-zm-fill-mask-${dataKey}`}>
                                    <rect
                                        width="100%"
                                        height="100%"
                                        fill={`url(#${chartId}-zm-vertical-fade)`}
                                    />
                                </mask>
                                <pattern
                                    id={`${chartId}-zm-fill-${dataKey}`}
                                    patternUnits="userSpaceOnUse"
                                    width="100%"
                                    height="100%"
                                >
                                    <rect
                                        width="100%"
                                        height="100%"
                                        fill={`url(#${chartId}-zm-${dataKey})`}
                                        mask={`url(#${chartId}-zm-fill-mask-${dataKey})`}
                                    />
                                </pattern>
                            </>
                        )}
                    </React.Fragment>
                );
            })}
        </>
    );

    if (variant === "line") {
        return (
            <ResponsiveContainer width="100%" height="100%">
                <LineChart
                    data={data}
                    margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
                >
                    <defs>{defsContent}</defs>
                    {keys.map((dk) => (
                        <Line
                            key={dk}
                            type={curveType}
                            dataKey={dk}
                            stroke={`url(#${chartId}-zm-${dk})`}
                            strokeWidth={1}
                            strokeOpacity={0.5}
                            strokeDasharray={dashArray}
                            connectNulls={connectNulls}
                            dot={false}
                            activeDot={false}
                            isAnimationActive={false}
                        />
                    ))}
                </LineChart>
            </ResponsiveContainer>
        );
    }

    if (variant === "bar") {
        const r = barRadius ?? 3;

        return (
            <ResponsiveContainer width="100%" height="100%">
                <BarChart
                    data={data}
                    margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
                    barGap={2}
                    barSize={14}
                >
                    <defs>{defsContent}</defs>
                    {keys.map((dk) => (
                        <Bar
                            key={dk}
                            dataKey={dk}
                            fill={`url(#${chartId}-zm-${dk})`}
                            fillOpacity={0.35}
                            stackId={stacked ? "zm-stack" : undefined}
                            isAnimationActive={false}
                            radius={[r, r, r, r]}
                        />
                    ))}
                </BarChart>
            </ResponsiveContainer>
        );
    }

    // Default: area
    return (
        <ResponsiveContainer width="100%" height="100%">
            <AreaChart
                data={data}
                margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            >
                <defs>{defsContent}</defs>
                {keys.map((dk) => (
                    <Area
                        key={dk}
                        type={curveType}
                        dataKey={dk}
                        stroke={`url(#${chartId}-zm-${dk})`}
                        fill={`url(#${chartId}-zm-fill-${dk})`}
                        strokeWidth={1}
                        strokeOpacity={0.5}
                        strokeDasharray={dashArray}
                        connectNulls={connectNulls}
                        fillOpacity={1}
                        stackId={stacked ? "zm-stack" : undefined}
                        dot={false}
                        activeDot={false}
                        isAnimationActive={false}
                    />
                ))}
            </AreaChart>
        </ResponsiveContainer>
    );
}

// ─── useEvilBrush Hook ──────────────────────────────────────────────────────

function useEvilBrush<TData extends Record<string, unknown>>({
    data,
    defaultStartIndex = 0,
    defaultEndIndex,
}: {
    data: TData[];
    defaultStartIndex?: number;
    defaultEndIndex?: number;
}) {
    const [rangeState, setRangeState] = React.useState<{
        dataLength: number;
        range: EvilBrushRange;
    }>(() => ({
        dataLength: data.length,
        range: clampRangeToData(
            {
                startIndex: defaultStartIndex,
                endIndex: defaultEndIndex ?? getMaxIndex(data.length),
            },
            data.length,
        ),
    }));

    const range = React.useMemo(() => {
        if (rangeState.dataLength !== data.length) {
            return {
                startIndex: 0,
                endIndex: getMaxIndex(data.length),
            };
        }

        return clampRangeToData(rangeState.range, data.length);
    }, [rangeState, data.length]);

    // Defer the range used for data slicing — the brush handles move at the

    // immediate `range` cadence while the expensive chart re-render uses the
    // deferred value.  React can skip intermediate slices during fast drags.
    const deferredRange = React.useDeferredValue(range);

    const setRangeForCurrentData = React.useCallback(
        (nextRange: EvilBrushRange) => {
            setRangeState({
                dataLength: data.length,
                range: clampRangeToData(nextRange, data.length),
            });
        },
        [data.length],
    );

    const visibleData = React.useMemo(
        () => data.slice(deferredRange.startIndex, deferredRange.endIndex + 1),
        [data, deferredRange.startIndex, deferredRange.endIndex],
    );

    return {
        range,
        visibleData,
        brushProps: {
            startIndex: range.startIndex,
            endIndex: range.endIndex,
            onChange: setRangeForCurrentData,
        } satisfies Pick<
            EvilBrushProps,
            "startIndex" | "endIndex" | "onChange"
        >,
    };
}

export {
    EvilBrush,
    type EvilBrushProps,
    type EvilBrushRange,
    type EvilBrushVariant,
    useEvilBrush,
};
