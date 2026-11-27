import { act } from "react";
import type { DateRange } from "react-day-picker";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { TimeRangePicker } from "@/app/components/time-range-picker";

const selected = { from: new Date(2026, 0, 2), to: new Date(2026, 0, 5) };
vi.mock("@repo/design-system/components/calendar", () => ({
    Calendar: ({
        selected: draft,
        onSelect,
    }: {
        selected?: DateRange;
        onSelect: (range: DateRange) => void;
    }) => (
        <button type="button" onClick={() => onSelect(selected)}>
            {draft?.from ? "Change draft" : "Choose dates"}
        </button>
    ),
}));

/** Exercise actual Base UI events so the test catches mistaking its selection array for a period. */
it("emits a single preset and applies custom dates only when confirmed", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const change = vi.fn();
    const click = async (text: string) => {
        const button = Array.from(document.querySelectorAll("button")).find(
            (entry) => entry.textContent === text,
        );
        if (!button) throw new Error(`Missing button: ${text}`);
        await act(async () => button.click());
    };
    try {
        await act(async () =>
            root.render(
                <TimeRangePicker
                    value={{ period: "month" }}
                    onChange={change}
                />,
            ),
        );
        await click("7d");
        expect(change.mock.calls).toEqual([
            [{ period: "week", startDate: undefined, endDate: undefined }],
        ]);
        await click("Custom");
        await click("Choose dates");
        await click("Cancel");
        expect(change).toHaveBeenCalledTimes(1);
        await click("Custom");
        await click("Choose dates");
        await click("Apply");
        expect(change).toHaveBeenLastCalledWith({
            period: "custom",
            startDate: selected.from,
            endDate: selected.to,
        });
    } finally {
        await act(async () => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    }
});
