import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TaxReportActions } from "../../app/components/wealth/planning/tax/report-actions";
import {
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
} from "../finance/tax-planning";

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const estimate = estimateTaxPlanning(INITIAL_TAX_PLANNING_INPUT);
    if (estimate.status !== "estimated")
        throw new Error("Expected tax estimate");
    await act(async () =>
        root.render(
            <TaxReportActions
                input={INITIAL_TAX_PLANNING_INPUT}
                estimate={estimate}
            />,
        ),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});
async function click(text: string) {
    const button = [...container.querySelectorAll("button")].find(
        (el) => el.textContent === text,
    );
    if (!button) throw new Error(`Missing button: ${text}`);
    await act(async () => button.click());
}
it("handles denied clipboard access with an accessible alternative", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal(
        "navigator",
        Object.create(navigator, { clipboard: { value: { writeText } } }),
    );
    await click("Copy estimate");
    expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("Calculation version"),
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
        "Download the estimate instead",
    );
});
it("revokes replaced downloads and cleans up its print frame on unmount", async () => {
    const create = vi
        .fn()
        .mockReturnValueOnce("blob:first")
        .mockReturnValueOnce("blob:second");
    const revoke = vi.fn();
    vi.stubGlobal(
        "URL",
        class extends URL {
            static createObjectURL = create;
            static revokeObjectURL = revoke;
        },
    );
    const download = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => undefined);
    await click("Download CSV");
    await click("Download CSV");
    expect(download).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenCalledWith("blob:first");
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    vi.spyOn(
        HTMLIFrameElement.prototype,
        "contentWindow",
        "get",
    ).mockReturnValue(window);
    await click("Print estimate");
    expect(print).toHaveBeenCalledTimes(1);
    const frame = document.querySelector("iframe");
    expect(frame?.contentDocument?.body.textContent).toContain(
        "Stash tax planning estimate",
    );
    await act(async () => root.unmount());
    expect(frame?.isConnected).toBe(false);
    expect(revoke).toHaveBeenCalledWith("blob:second");
    root = createRoot(container);
});
