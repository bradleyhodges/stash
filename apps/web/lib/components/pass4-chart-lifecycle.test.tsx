import { EChartsBarChart } from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { EChartsComposedChart } from "@repo/design-system/components/evilcharts/charts/echarts-composed-chart";
import { EChartsLineChart } from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { EChartsPieChart } from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import { EChartsRadialChart } from "@repo/design-system/components/evilcharts/charts/echarts-radial-chart";
import { EChartsSankeyChart } from "@repo/design-system/components/evilcharts/charts/echarts-sankey-chart";
import {
    Chart,
    type ChartProps,
} from "@repo/design-system/components/kumo/components/chart/EChart";
import { formatCalendarDay } from "@repo/design-system/components/ui/calendar-day";
import {
    act,
    type ReactNode,
    StrictMode,
    Suspense,
    startTransition,
} from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const painter = vi.hoisted(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        measureText: (text: string) => ({ width: text.length * 7 }),
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
    } as unknown as CanvasRenderingContext2D);
    const instances: {
        on: ReturnType<typeof vi.fn>;
        getOption: () => object;
        getWidth: () => number;
        resize: ReturnType<typeof vi.fn>;
        dispose: ReturnType<typeof vi.fn>;
        setOption: ReturnType<typeof vi.fn>;
    }[] = [];

    return {
        instances,
        init: vi.fn(() => {
            const chart = {
                on: vi.fn(),
                off: vi.fn(),
                dispose: vi.fn(),
                resize: vi.fn(),
                setOption: vi.fn(),
                getWidth: () => 0,
                getHeight: () => 0,
                getOption: () => ({}),
                dispatchAction: vi.fn(),
                getZr: () => ({
                    on: vi.fn(),
                    off: vi.fn(),
                    add: vi.fn(),
                    remove: vi.fn(),
                }),
            };
            instances.push(chart);

            return chart;
        }),
    };
});
vi.mock("@repo/design-system/node_modules/echarts/core.js", async (load) => ({
    ...(await load<Record<string, unknown>>()),
    init: painter.init,
}));

const renderers: [string, (renderer: "canvas" | "svg") => ReactNode][] = [
    [
        "bar",
        (renderer) => (
            <EChartsBarChart
                data={[]}
                config={{}}
                renderer={renderer}
                animation={false}
            />
        ),
    ],
    [
        "composed",
        (renderer) => (
            <EChartsComposedChart
                data={[]}
                config={{}}
                renderer={renderer}
                animation={false}
            />
        ),
    ],
    [
        "line",
        (renderer) => (
            <EChartsLineChart
                data={[]}
                config={{}}
                renderer={renderer}
                animation={false}
            />
        ),
    ],
    [
        "pie",
        (renderer) => (
            <EChartsPieChart
                dataKey="value"
                nameKey="name"
                data={[]}
                config={{}}
                renderer={renderer}
                animation={false}
            />
        ),
    ],
    [
        "radial",
        (renderer) => (
            <EChartsRadialChart
                nameKey="name"
                data={[]}
                config={{}}
                renderer={renderer}
            />
        ),
    ],
    [
        "sankey",
        (renderer) => (
            <EChartsSankeyChart
                data={{ nodes: [], links: [] }}
                config={{}}
                renderer={renderer}
                animation={false}
            >
                {null}
            </EChartsSankeyChart>
        ),
    ],
];

it.each(renderers)(
    "%s owns its painter through strict mount, updates, replacement and unmount",
    async (_name, view) => {
        Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);
        const start = painter.instances.length;
        try {
            await act(async () =>
                root.render(<StrictMode>{view("canvas")}</StrictMode>),
            );
            const mounted = painter.instances.length;
            expect(mounted - start).toBe(2);
            expect(painter.instances[start]?.dispose).toHaveBeenCalledTimes(1);
            await act(async () =>
                root.render(<StrictMode>{view("canvas")}</StrictMode>),
            );
            expect(painter.instances.length).toBe(mounted);
            await act(async () =>
                root.render(<StrictMode>{view("svg")}</StrictMode>),
            );
            expect(painter.instances.length).toBe(mounted + 1);
            expect(
                painter.instances[mounted - 1]?.dispose,
            ).toHaveBeenCalledTimes(1);
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
        for (const instance of painter.instances.slice(start))
            expect(instance.dispose).toHaveBeenCalledTimes(1);
    },
);

it("uses the committed brush callback and data length while a new bar chart render is suspended", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const original = vi.fn();
    const replacement = vi.fn();
    const pending = new Promise<never>(() => {});
    const Pending = vi.fn((): never => {
        throw pending;
    });
    const rows = [{ name: "A" }, { name: "B" }, { name: "C" }];
    const view = (
        data: typeof rows,
        onChange: (range: { startIndex: number; endIndex: number }) => void,
        suspend = false,
    ) => (
        <Suspense>
            <EChartsBarChart data={data} config={{}} animation={false}>
                <EChartsBarChart.Brush onChange={onChange} />
            </EChartsBarChart>
            {suspend && <Pending />}
        </Suspense>
    );

    try {
        await act(async () => root.render(view(rows.slice(0, 2), original)));
        const chart = painter.instances.at(-1);
        const onZoom = chart?.on.mock.calls.find(
            ([event]) => event === "datazoom",
        )?.[1];
        if (!chart || typeof onZoom !== "function")
            throw new Error("Missing brush subscription");
        vi.spyOn(chart, "getOption").mockReturnValue({
            dataZoom: [{ start: 0, end: 100 }],
        });

        await act(async () =>
            startTransition(() => root.render(view(rows, replacement, true))),
        );
        expect(Pending).toHaveBeenCalled();
        onZoom();
        expect(original).toHaveBeenCalledExactlyOnceWith({
            startIndex: 0,
            endIndex: 1,
        });
        expect(replacement).not.toHaveBeenCalled();

        await act(async () => root.render(view(rows, replacement)));
        onZoom();
        expect(replacement).toHaveBeenCalledExactlyOnceWith({
            startIndex: 0,
            endIndex: 2,
        });
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
});

it("moves bar chart resize observation and loading frames to the replacement painter", async () => {
    const listeners = new Set<() => void>();
    vi.useFakeTimers();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(private readonly notify: () => void) {}
            observe() {
                listeners.add(this.notify);
            }
            disconnect() {
                listeners.delete(this.notify);
            }
        },
    );
    const container = document.createElement("div");
    const root = createRoot(container);
    const show = (renderer: "canvas" | "svg") =>
        act(async () =>
            root.render(
                <EChartsBarChart
                    data={[]}
                    config={{}}
                    isLoading
                    animation={false}
                    renderer={renderer}
                />,
            ),
        );

    try {
        await show("canvas");
        const retired = painter.instances.at(-1);
        if (!retired) throw new Error("Missing initial painter");
        const retiredWidth = vi.spyOn(retired, "getWidth").mockReturnValue(1);
        await show("svg");
        const current = painter.instances.at(-1);
        if (!current || current === retired)
            throw new Error("Missing replacement painter");
        const currentWidth = vi.spyOn(current, "getWidth").mockReturnValue(1);
        retiredWidth.mockClear();

        // A resize notification and successive animation frames must reach the live instance only.
        for (const notify of listeners) notify();
        expect(current.resize).toHaveBeenCalledOnce();
        expect(retired.resize).not.toHaveBeenCalled();
        currentWidth.mockClear();
        await act(async () => vi.advanceTimersByTime(48));
        expect(currentWidth).toHaveBeenCalled();
        expect(retiredWidth).not.toHaveBeenCalled();
    } finally {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
        vi.useRealTimers();
    }
    expect(listeners.size).toBe(0);
});

it("keeps the calendar's civil date at local midnight instead of shifting it through UTC", () => {
    expect(formatCalendarDay(new Date(2026, 9, 18))).toBe("2026-10-18");
    expect(formatCalendarDay(new Date(2026, 0, 2))).toBe("2026-01-02");
});

it("applies existing chart options and observes the replacement painter after theme and engine changes", async () => {
    const observers = new Map<
        ResizeObserverCallback,
        ReturnType<typeof vi.fn>
    >();
    const options = {};
    const onEvents = { click: vi.fn() };
    let width = 100;
    const clientWidth = vi
        .spyOn(Element.prototype, "clientWidth", "get")
        .mockImplementation(() => width);
    const makeChart = () => {
        let disposed = false;
        let measuredWidth = width;
        return {
            setOption: vi.fn(),
            resize: vi.fn(() => {
                measuredWidth = width;
            }),
            getWidth: () => measuredWidth,
            getHeight: () => 0,
            on: vi.fn(),
            off: vi.fn(),
            isDisposed: () => disposed,
            dispose: () => {
                disposed = true;
            },
        };
    };
    const instances: ReturnType<typeof makeChart>[] = [];
    const init = () => {
        const instance = makeChart();
        instances.push(instance);
        return instance;
    };
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe = vi.fn();
            disconnect = vi.fn();
            constructor(callback: ResizeObserverCallback) {
                observers.set(callback, this.disconnect);
            }
        },
    );

    const root = createRoot(document.createElement("div"));
    const firstEngine = { init } as unknown as ChartProps["echarts"];
    const secondEngine = { init } as unknown as ChartProps["echarts"];
    try {
        for (const [engine, dark] of [
            [firstEngine, false],
            [firstEngine, true],
            [secondEngine, true],
        ] as const) {
            await act(async () =>
                root.render(
                    <Chart
                        echarts={engine}
                        options={options}
                        onEvents={onEvents}
                        isDarkMode={dark}
                    />,
                ),
            );
            const current = instances.at(-1);
            expect
                .soft(current?.setOption)
                .toHaveBeenCalledExactlyOnceWith(options, {
                    notMerge: false,
                    lazyUpdate: true,
                });
            expect(current?.on).toHaveBeenCalledWith(
                "click",
                expect.any(Function),
            );
            for (const [callback, disconnect] of observers) {
                if (!disconnect.mock.calls.length)
                    callback([], {} as ResizeObserver);
            }
            // The initial delivery has the painter's dimensions. The following one is a real resize.
            width += 10;
            for (const [callback, disconnect] of observers) {
                if (!disconnect.mock.calls.length)
                    callback([], {} as ResizeObserver);
            }
            expect.soft(current?.resize).toHaveBeenCalledTimes(1);
            for (const retired of instances.slice(0, -1)) {
                expect(retired.isDisposed()).toBe(true);
                expect.soft(retired.resize).toHaveBeenCalledTimes(1);
            }
        }
        expect(instances).toHaveLength(3);

        // Updating the callback should retain its wrapper and forward only to the new handler.
        const current = instances[2];
        const wrapper = current.on.mock.calls[0][1];
        const nextEvents = { click: vi.fn() };
        await act(async () =>
            root.render(
                <Chart
                    echarts={secondEngine}
                    isDarkMode
                    options={options}
                    onEvents={nextEvents}
                />,
            ),
        );
        expect(current.off).toHaveBeenCalledExactlyOnceWith("click", wrapper);
        expect(current.on).toHaveBeenLastCalledWith("click", wrapper);
        wrapper({ dataIndex: 3 });
        expect(nextEvents.click).toHaveBeenCalledExactlyOnceWith({
            dataIndex: 3,
        });
        expect(onEvents.click).not.toHaveBeenCalled();
    } finally {
        await act(async () => root.unmount());
        clientWidth.mockRestore();
        vi.unstubAllGlobals();
    }

    for (const disconnect of observers.values())
        expect(disconnect).toHaveBeenCalledOnce();
    for (const chart of instances) expect(chart.off).toHaveBeenCalledWith();
});
