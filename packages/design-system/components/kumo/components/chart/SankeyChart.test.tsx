import type { EChartsOption } from "echarts";
import * as echarts from "echarts/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { SankeyChart } from "./SankeyChart";

const renderChart = vi.hoisted(() =>
    vi.fn((_props: { options: EChartsOption }) => null),
);
vi.mock("./EChart", () => ({ Chart: renderChart }));

it("keeps separate nodes and link endpoints when display names repeat", () => {
    renderToStaticMarkup(
        <SankeyChart
            echarts={echarts}
            nodes={[
                { name: "Savings" },
                { name: "Savings" },
                { name: "Total" },
            ]}
            links={[
                { source: 0, target: 2, value: 10 },
                { source: 1, target: 2, value: 20 },
            ]}
        />,
    );

    expect(renderChart.mock.calls[0]?.[0].options.series).toMatchObject([
        {
            data: [{ name: "0" }, { name: "1" }, { name: "2" }],
            links: [
                { source: "0", target: "2", value: 10 },
                { source: "1", target: "2", value: 20 },
            ],
        },
    ]);
});
