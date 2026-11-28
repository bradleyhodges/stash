import { LegendOverlay } from "@repo/design-system/components/evilcharts/ui/echarts-legend";
import { loadRecharts } from "@repo/design-system/components/evilcharts/ui/recharts-loader";
import { useChartSelection } from "@repo/design-system/components/evilcharts/ui/use-chart-selection";
import {
    ChartContainer,
    ChartLegendContent,
} from "@repo/design-system/components/ui/chart";
import { FieldError } from "@repo/design-system/components/ui/field";
import { VanishingInputPlaceholder } from "@repo/design-system/components/vanishing-input-placeholder";
import {
    act,
    type ReactNode,
    StrictMode,
    Suspense,
    startTransition,
    use,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("framer-motion", () => ({
    domAnimation: {},
    LazyMotion: ({ children }: { children: ReactNode }) => children,
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: {
        div: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    },
}));

vi.mock("framer-motion/m", () => ({
    div: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("recharts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("recharts")>()),
    ResponsiveContainer: ({ children }: { children: ReactNode }) => children,
}));

let container: HTMLDivElement;
let root: Root;

/** Exercise selection notifications both before and during an uncommitted render. */
const Selection = ({
    notify,
    pending,
}: {
    notify: (key: string | null) => void;
    pending?: Promise<never>;
}) => {
    const [key, toggle] = useChartSelection(null, notify);
    if (pending) use(pending);

    return (
        <button type="button" onClick={() => toggle("salary")}>
            {key ?? "none"}
        </button>
    );
};

function button() {
    const element = container.querySelector("button");
    if (!element) throw new Error("Expected a button");

    return element;
}
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
});

it("notifies each chart selection once, including consecutive events in one batch", async () => {
    const notify = vi.fn();
    await act(async () =>
        root.render(
            <StrictMode>
                <Selection notify={notify} />
            </StrictMode>,
        ),
    );
    const selectedButton = button();
    expect(notify).not.toHaveBeenCalled();
    await act(async () => selectedButton.click());
    expect(notify.mock.calls).toEqual([["salary"]]);
    await act(async () => {
        selectedButton.click();
        selectedButton.click();
    });
    expect(notify.mock.calls).toEqual([["salary"], [null], ["salary"]]);
    expect(selectedButton.textContent).toBe("salary");
});

it("keeps the committed selection callback during a suspended update", async () => {
    const original = vi.fn();
    const uncommitted = vi.fn();
    const pending = new Promise<never>(() => {});
    const observed = vi.spyOn(pending, "then");
    await act(async () =>
        root.render(
            <Suspense>
                <Selection notify={original} />
            </Suspense>,
        ),
    );
    await act(async () =>
        startTransition(() =>
            root.render(
                <Suspense>
                    <Selection notify={uncommitted} pending={pending} />
                </Suspense>,
            ),
        ),
    );
    expect(observed).toHaveBeenCalled();
    await act(async () => button().click());
    expect(original).toHaveBeenCalledExactlyOnceWith("salary");
    expect(uncommitted).not.toHaveBeenCalled();
});

it("renders selectable legend entries as focusable buttons with pressed state", async () => {
    const toggle = vi.fn();
    const props = {
        seriesKeys: ["salary", "rent"],
        config: { salary: { label: "Salary" }, rent: { label: "Rent" } },
        variant: "square" as const,
        align: "left" as const,
        verticalAlign: "bottom" as const,
        selectedKey: "salary",
        hoveredKey: null,
        isClickable: true,
        onToggle: toggle,
        style: {},
    };
    await act(async () => root.render(<LegendOverlay {...props} />));
    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("false");
    buttons[1].focus();
    expect(document.activeElement).toBe(buttons[1]);
    await act(async () => buttons[1].click());
    expect(toggle).toHaveBeenCalledExactlyOnceWith("rent");
    await act(async () =>
        root.render(<LegendOverlay {...props} isClickable={false} />),
    );
    expect(container.querySelectorAll("button")).toHaveLength(0);
});

it("preserves field error nodes when earlier validation messages disappear", async () => {
    await act(async () =>
        root.render(
            <FieldError
                errors={[
                    { message: "First" },
                    { message: "Second" },
                    { message: "Third" },
                ]}
            />,
        ),
    );
    const retained = [...container.querySelectorAll("li")].find(
        (node) => node.textContent === "Second",
    );
    await act(async () =>
        root.render(
            <FieldError
                errors={[{ message: "Second" }, { message: "Third" }]}
            />,
        ),
    );
    expect(container.querySelector("li")).toBe(retained);
});

it("preserves distinct pie legend rows sharing a data key when reordered", async () => {
    const payload = [
        {
            dataKey: "amount",
            value: "Rent",
            color: "red",
            type: "square" as const,
            payload: { id: "rent" },
        },
        {
            dataKey: "amount",
            value: "Salary",
            color: "blue",
            type: "square" as const,
            payload: { id: "salary" },
        },
    ];
    const config = { Rent: { label: "Rent" }, Salary: { label: "Salary" } };
    const legend = (items: typeof payload) => (
        <ChartContainer config={config}>
            <ChartLegendContent nameKey="value" payload={items} />
        </ChartContainer>
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        await act(async () => {
            root.render(legend(payload));
            await loadRecharts();
        });
        const rent = [...container.querySelectorAll("div")].find(
            (node) => node.textContent === "Rent",
        );
        expect(rent).toBeDefined();
        await act(async () => root.render(legend([payload[1], payload[0]])));
        expect(
            [...container.querySelectorAll("div")].find(
                (node) => node.textContent === "Rent",
            ),
        ).toBe(rent);
        expect(container.textContent).toBe("SalaryRent");
        expect(errors.mock.calls.flat().join(" ")).not.toContain("same key");
    } finally {
        errors.mockRestore();
    }
});

it("keeps falsy legend IDs distinct from repeated labels without IDs", async () => {
    const values = [
        { value: "Rent", payload: { id: 0 } },
        { value: "Rent", payload: { id: "" } },
        { value: "Rent", payload: { id: "0" } },
        { value: "Rent" },
        { value: "Rent" },
    ];
    const legend = (items: typeof values) => (
        <ChartContainer config={{ Rent: { label: "Rent" } }}>
            <ChartLegendContent nameKey="value" payload={items} />
        </ChartContainer>
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        await act(async () => {
            root.render(legend(values));
            await loadRecharts();
        });
        const rows = [...container.querySelectorAll("div")].filter(
            (node) => node.textContent === "Rent",
        );
        expect(rows).toHaveLength(5);
        await act(async () => root.render(legend([...values].reverse())));
        const reordered = [...container.querySelectorAll("div")].filter(
            (node) => node.textContent === "Rent",
        );
        expect(reordered[2]).toBe(rows[2]);
        expect(reordered[3]).toBe(rows[1]);
        expect(reordered[4]).toBe(rows[0]);
        expect(errors.mock.calls.flat().join(" ")).not.toContain("same key");
    } finally {
        errors.mockRestore();
    }
});

it("replaces placeholder intervals and handles shrinking or empty lists", async () => {
    vi.useFakeTimers();
    await act(async () =>
        root.render(
            <VanishingInputPlaceholder
                placeholders={["first", "second"]}
                interval={100}
            />,
        ),
    );
    await act(async () => vi.advanceTimersByTime(100));
    expect(container.textContent).toBe("second");
    await act(async () =>
        root.render(
            <VanishingInputPlaceholder
                placeholders={["new first", "new second"]}
                interval={1000}
            />,
        ),
    );
    expect(container.textContent).toBe("new second");
    await act(async () => vi.advanceTimersByTime(100));
    expect(container.textContent).toBe("new second");
    await act(async () => vi.advanceTimersByTime(900));
    expect(container.textContent).toBe("new first");
    await act(async () =>
        root.render(
            <VanishingInputPlaceholder placeholders={[]}>
                <input />
            </VanishingInputPlaceholder>,
        ),
    );
    expect(container.querySelector("input")).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
});
