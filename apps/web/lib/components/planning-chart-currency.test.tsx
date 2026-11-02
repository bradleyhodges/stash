import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PlanningChart } from "../../app/components/wealth/planning/chart";
import { money } from "../wealth/format";

// Exercise the production formatters while avoiding jsdom's missing SVG layout.
vi.mock("@repo/design-system/components/evilcharts/charts/area-chart", () => ({
    EvilAreaChart: ({ children }: { children: ReactNode }) => (
        <div>{children}</div>
    ),
    YAxis: ({
        tickFormatter,
    }: {
        tickFormatter: (value: number) => string;
    }) => <output>{tickFormatter(1000)}</output>,
    XAxis: () => null,
    Area: () => null,
    Grid: () => null,
}));
vi.mock("@repo/design-system/components/evilcharts/ui/tooltip", () => ({
    ChartTooltip: ({
        content,
    }: {
        content: (props: {
            active: boolean;
            payload: {
                payload: { x: number; value: number; secondary: number };
            }[];
        }) => ReactNode;
    }) =>
        content({
            active: true,
            payload: [{ payload: { x: 30, value: 2000, secondary: 3000 } }],
        }),
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it.each(["AUD", "NZD", "USD"])(
    "uses %s consistently in the projection axis, tooltip and target",
    async (currency) => {
        await act(async () =>
            root.render(
                <PlanningChart
                    currency={currency}
                    label="Accessible portfolio"
                    secondaryLabel="Separate balance"
                    xLabel="Age"
                    target={4000}
                    points={[
                        { x: 30, value: 2000, secondary: 3000 },
                        { x: 31, value: 2500, secondary: 3500 },
                    ]}
                />,
            ),
        );
        expect(container.querySelector("output")?.textContent).toBe(
            new Intl.NumberFormat("en-AU", {
                notation: "compact",
                style: "currency",
                currency,
                maximumFractionDigits: 1,
            }).format(1000),
        );
        expect(
            container.querySelector('[role="status"]')?.textContent,
        ).toContain(money(2000, currency));
        expect(
            container.querySelector('[role="status"]')?.textContent,
        ).toContain(money(3000, currency));
        expect(container.querySelector("figcaption")?.textContent).toContain(
            `Accessible portfolio · ${currency}`,
        );
        expect(container.querySelector("figcaption")?.textContent).toContain(
            `Target ${money(4000, currency)}`,
        );
    },
);
