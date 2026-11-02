import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetPreferences } from "../../app/components/settings/preferences/budget-preferences";

const api = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: api.query,
    useBudgetPlanCommand: () => api.save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));

let root: Root;
let container: HTMLDivElement;
const render = () => act(async () => root.render(<BudgetPreferences />));
function checkbox(index: number) {
    return container.querySelectorAll<HTMLElement>('[role="checkbox"]')[index];
}
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.clearAllMocks();
    api.query.mockReturnValue({ data: { entries: [] }, error: null });
    api.save.mockResolvedValue({ success: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await render();
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

describe("budget display settings", () => {
    it("defaults totals off and cents on, and updates only the selected preference", async () => {
        expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
        expect(checkbox(1).getAttribute("aria-checked")).toBe("true");
        await act(async () => checkbox(0).click());
        expect(api.save).toHaveBeenLastCalledWith({
            action: "preferences.save",
            requestId: expect.any(String),
            showCategoryTotals: true,
        });
        expect(container.textContent).toContain("Preferences saved.");
        await act(async () => checkbox(1).click());
        expect(api.save).toHaveBeenLastCalledWith({
            action: "preferences.save",
            requestId: expect.any(String),
            showCents: false,
        });
    });
    it("restores saved settings from the server", async () => {
        api.query.mockReturnValue({
            data: {
                entries: [],
                editor: { showCategoryTotals: true, showCents: false },
            },
            error: null,
        });
        await render();
        expect(checkbox(0).getAttribute("aria-checked")).toBe("true");
        expect(checkbox(1).getAttribute("aria-checked")).toBe("false");
    });
    it("retains the saved value and exposes failures", async () => {
        api.save.mockRejectedValueOnce(new Error("Unable to save"));
        await act(async () => checkbox(0).click());
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(
            "Unable to save",
        );
        expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
        expect(container.textContent).not.toContain("Preferences saved.");
    });
    it("disables both controls until a pending save settles", async () => {
        let finish!: () => void;
        api.save.mockReturnValueOnce(
            new Promise<void>((resolve) => {
                finish = resolve;
            }),
        );
        await act(async () => checkbox(0).click());
        expect(checkbox(0).getAttribute("aria-disabled")).toBe("true");
        expect(checkbox(1).getAttribute("aria-disabled")).toBe("true");
        expect(
            container.querySelector<HTMLButtonElement>("[role=combobox]")
                ?.disabled,
        ).toBe(true);
        await act(async () => finish());
        expect(checkbox(0).getAttribute("aria-disabled")).not.toBe("true");
    });
    it("saves and restores the selected default income plan", async () => {
        const control = container.querySelector<HTMLElement>("[role=combobox]");
        expect(control?.textContent).toContain("All sources, each fortnight");
        if (!control) throw new Error("Missing default income plan");
        await act(async () => control.click());
        const option = [
            ...document.querySelectorAll<HTMLElement>("[role=option]"),
        ].find((item) => item.textContent === "All sources, each month");
        if (!option) throw new Error("Missing monthly option");
        await act(async () => option.click());
        expect(api.save).toHaveBeenLastCalledWith({
            action: "preferences.save",
            requestId: expect.any(String),
            paydaySource: "all:month",
        });
        api.query.mockReturnValue({
            data: { entries: [], editor: { paydaySource: "all:month" } },
            error: null,
        });
        await render();
        expect(control.textContent).toContain("All sources, each month");
    });
});
