import { EChartsBarChart } from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { EChartsComposedChart } from "@repo/design-system/components/evilcharts/charts/echarts-composed-chart";
import { EChartsLineChart } from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { EChartsPieChart } from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import { EChartsRadialChart } from "@repo/design-system/components/evilcharts/charts/echarts-radial-chart";
import { EChartsSankeyChart } from "@repo/design-system/components/evilcharts/charts/echarts-sankey-chart";
import { formatCalendarDay } from "@repo/design-system/components/ui/calendar-day";
import { act, type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const painter = vi.hoisted(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        measureText: (text: string) => ({ width: text.length * 7 }),
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
    } as unknown as CanvasRenderingContext2D);
    const instances: Array<{
        dispose: ReturnType<typeof vi.fn>;
        setOption: ReturnType<typeof vi.fn>;
    }> = [];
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
                getZr: () => ({ on: vi.fn(), off: vi.fn() }),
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

const renderers: Array<[string, (renderer: "canvas" | "svg") => ReactNode]> = [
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

it("keeps the calendar's civil date at local midnight instead of shifting it through UTC", () => {
    expect(formatCalendarDay(new Date(2026, 9, 18))).toBe("2026-10-18");
    expect(formatCalendarDay(new Date(2026, 0, 2))).toBe("2026-01-02");
});
