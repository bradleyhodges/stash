import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LoanProjectionPreferences } from "../../app/components/settings/preferences/loan-projection-preferences";

const api = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/wealth/preferences", () => ({
    useWealthPreferences: api.query,
    useSaveWealthPreferences: () => api.save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));
let root: Root;
let container: HTMLDivElement;
const render = () =>
    act(async () => root.render(<LoanProjectionPreferences />));
function checkbox() {
    const element = container.querySelector<HTMLElement>('[role="checkbox"]');
    if (!element) throw new Error("Expected the historical rate preference");

    return element;
}
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.resetAllMocks();
    api.query.mockReturnValue({
        data: { useHistoricalRateScenarios: true },
        error: null,
    });
    api.save.mockResolvedValue({ useHistoricalRateScenarios: false });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await render();
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
it("shows the default enabled value and saves an explicit opt-out", async () => {
    expect(checkbox().getAttribute("aria-checked")).toBe("true");
    await act(async () => checkbox().click());
    expect(api.save).toHaveBeenCalledWith({
        useHistoricalRateScenarios: false,
    });
    expect(container.textContent).toContain("Preferences saved.");
});
it("loads a persisted opt-out and allows restoring scenarios", async () => {
    api.query.mockReturnValue({
        data: { useHistoricalRateScenarios: false },
        error: null,
    });
    await render();
    expect(checkbox().getAttribute("aria-checked")).toBe("false");
    await act(async () => checkbox().click());
    expect(api.save).toHaveBeenCalledWith({ useHistoricalRateScenarios: true });
});
it("retains the persisted value and reports failed saves", async () => {
    api.save.mockRejectedValueOnce(new Error("Unable to save"));
    await act(async () => checkbox().click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        "Unable to save",
    );
    expect(checkbox().getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).not.toContain("Preferences saved.");
});
it("disables the control while a save is pending", async () => {
    let finish!: () => void;
    api.save.mockReturnValueOnce(
        new Promise<void>((resolve) => {
            finish = resolve;
        }),
    );
    await act(async () => checkbox().click());
    expect(checkbox().getAttribute("aria-disabled")).toBe("true");
    expect(container.textContent).toContain("Saving…");
    await act(async () => finish());
    expect(checkbox().getAttribute("aria-disabled")).not.toBe("true");
});
it("offers retry instead of displaying a misleading default after a read failure", async () => {
    const refetch = vi.fn();
    api.query.mockReturnValue({
        data: undefined,
        error: new Error("Unable to load preferences"),
        refetch,
    });
    await render();
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "couldn’t be loaded",
    );
    expect(container.textContent).not.toContain("Unable to load preferences");
    await act(async () =>
        container.querySelector<HTMLButtonElement>("button")?.click(),
    );
    expect(refetch).toHaveBeenCalledOnce();
});
