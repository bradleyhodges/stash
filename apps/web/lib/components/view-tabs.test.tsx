import { Tabs } from "@repo/design-system/components/tabs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { CollectionFooter } from "../../app/components/wealth/shared/collection-footer";
import {
    ViewTabsList,
    ViewTabsPanel,
} from "../../app/components/wealth/shared/view-tabs";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
});

beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function renderTabs(keepMounted = false) {
    await act(async () =>
        root.render(
            <Tabs defaultValue="salary">
                <ViewTabsList
                    label="Planning tools"
                    items={[
                        { value: "salary", label: "Salary" },
                        { value: "mortgage", label: "Mortgage" },
                    ]}
                />
                <ViewTabsPanel value="salary" keepMounted={keepMounted}>
                    <label>
                        Salary scenario
                        <input defaultValue="100000" />
                    </label>
                </ViewTabsPanel>
                <ViewTabsPanel value="mortgage" keepMounted={keepMounted}>
                    Mortgage scenario
                </ViewTabsPanel>
            </Tabs>,
        ),
    );

    return Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
}

describe("workspace view navigation", () => {
    it("moves focus with arrow keys and links the panel on activation", async () => {
        const [salary, mortgage] = await renderTabs();
        await act(async () => {
            salary.focus();
            salary.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowRight",
                    bubbles: true,
                }),
            );
        });
        expect(document.activeElement).toBe(mortgage);
        expect(mortgage.getAttribute("aria-selected")).toBe("false");
        await act(async () => mortgage.click());
        expect(mortgage.getAttribute("aria-selected")).toBe("true");
        expect(salary.getAttribute("aria-selected")).toBe("false");
        const panel = container.querySelector('[role="tabpanel"]');
        expect(panel?.id).toBe(mortgage.getAttribute("aria-controls"));
        expect(panel?.getAttribute("aria-labelledby")).toBe(mortgage.id);
        expect(panel?.textContent).toBe("Mortgage scenario");
        expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(1);
    });

    it("retains unsaved scenario inputs while kept panels are hidden", async () => {
        const [salary, mortgage] = await renderTabs(true);
        const input = container.querySelector("input");
        expect(input).not.toBeNull();
        if (!input) throw new Error("Scenario input missing");
        input.value = "125000";
        await act(async () => mortgage.click());
        expect(input.closest('[role="tabpanel"]')?.hasAttribute("hidden")).toBe(
            true,
        );
        await act(async () => salary.click());
        expect(container.querySelector("input")).toBe(input);
        expect(input.value).toBe("125000");
        expect(input.closest('[role="tabpanel"]')?.hasAttribute("hidden")).toBe(
            false,
        );
    });

    it("disables unavailable pages and announces the updated page", async () => {
        const onPage = vi.fn();
        await act(async () =>
            root.render(
                <CollectionFooter
                    page={1}
                    total={60}
                    hasMore
                    onPage={onPage}
                />,
            ),
        );
        let [previous, next] = Array.from(container.querySelectorAll("button"));
        expect(previous.disabled).toBe(true);
        await act(async () => previous.click());
        expect(onPage).not.toHaveBeenCalled();
        await act(async () => next.click());
        expect(onPage).toHaveBeenLastCalledWith(2);

        await act(async () =>
            root.render(
                <CollectionFooter
                    page={2}
                    total={60}
                    hasMore={false}
                    onPage={onPage}
                />,
            ),
        );
        [previous, next] = Array.from(container.querySelectorAll("button"));
        expect(next.disabled).toBe(true);
        expect(
            container.querySelector('[aria-live="polite"]')?.textContent,
        ).toBe("Page 2 · 60 records");
        await act(async () => previous.click());
        expect(onPage).toHaveBeenLastCalledWith(1);
    });
});
