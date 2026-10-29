import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

import { PropertyAssetCard } from "../../app/components/wealth/assets/property-card";
import type { Asset } from "../wealth/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/wealth/client", () => ({ useWealthCommand: () => save }));
vi.mock("@/lib/wealth/property-cover-client", () => ({
    usePropertyCover: () => vi.fn(),
}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@repo/design-system/fonts", () => ({
    font: {
        inter: { className: "font-inter" },
        figtree: { className: "font-figtree" },
    },
}));

const asset: Asset = {
    id: "property_01M4QMYT73B7FANB0FQAXJ2601",
    kind: "property",
    name: "Home",
    currency: "AUD",
    currentValue: 200,
    purchaseValue: 100,
    valuationDate: "2026-10-10",
    isPrimaryResidence: false,
    liabilityIds: [],
};
let container: HTMLDivElement, root: Root, cache: QueryClient;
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
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(async () => {
    save.mockReset().mockResolvedValue({ success: true });
    cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <PropertyAssetCard asset={asset} loans={[]} />
            </QueryClientProvider>,
        ),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
});
function element<T extends HTMLElement>(selector: string): T {
    const result = document.querySelector<T>(selector);
    if (!result) throw new Error(`Missing ${selector}`);

    return result;
}
function trigger() {
    return element<HTMLButtonElement>('[data-slot="dropdown-menu-trigger"]');
}

it("exposes property value and change as separate definition pairs", () => {
    const details = element<HTMLDListElement>("dl");
    expect(Array.from(details.children, (child) => child.tagName)).toEqual([
        "DT",
        "DD",
        "DT",
        "DD",
    ]);
    expect(details.children[0].textContent).toBe("Current value");
    expect(details.children[1].textContent).toContain("$200");
    expect(details.children[2].textContent).toBe("Value change");
    expect(details.children[3].textContent).toContain("+$100 since purchase");
});
async function openAction(label: string, keyboard = false) {
    await act(async () => trigger().click());
    const item = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((node) => node.textContent?.trim() === label);
    if (!item) throw new Error(`Missing action ${label}`);
    await act(async () => {
        if (keyboard) {
            item.focus();
            item.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "Enter",
                    bubbles: true,
                    cancelable: true,
                }),
            );
        } else item.click();
    });
    await vi.waitFor(() => {
        expect(document.querySelector('[role="menu"]')).toBeNull();
        expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    });
}
async function dismiss(label: "Cancel" | "Close") {
    const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ).find((node) => node.textContent?.trim() === label);
    if (!button) throw new Error(`Missing ${label}`);
    await act(async () => button.click());
    await vi.waitFor(() => {
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(document.activeElement).toBe(trigger());
    });
}

describe("property action menu dialogs", () => {
    it.each([
        ["Update property value", "Record a valuation", "Cancel"],
        ["Modify", "Edit property", "Close"],
        ["Archive", "Archive Home", "Cancel"],
    ] as const)(
        "keeps %s open after the menu unmounts and restores focus on dismissal",
        async (action, title, close) => {
            expect(trigger().querySelector("button")).toBeNull();
            await openAction(action);
            const dialog = element('[role="dialog"]');
            expect(dialog.querySelector("h2")?.textContent).toBe(title);
            await vi.waitFor(() => {
                expect(dialog.contains(document.activeElement)).toBe(true);
            });
            expect(save).not.toHaveBeenCalled();
            await dismiss(close);
            await openAction(action, true);
            expect(
                element('[role="dialog"]').querySelector("h2")?.textContent,
            ).toBe(title);
            await dismiss(close);
        },
    );

    it("keeps form values and the retry key after a failed save, then closes on success", async () => {
        save.mockRejectedValueOnce(new Error("Please try again"));
        await openAction("Update property value");
        const form = element<HTMLFormElement>('[role="dialog"] form');
        const submit = async () =>
            act(async () => {
                form.dispatchEvent(
                    new Event("submit", { bubbles: true, cancelable: true }),
                );
            });
        await submit();
        expect(element('[role="alert"]').textContent).toBe("Please try again");
        expect(new FormData(form).get("value")).toBe("200");
        expect(document.querySelector('[role="menu"]')).toBeNull();
        const first = save.mock.calls[0][0];
        expect(first.requestId).toMatch(/^[\da-f-]{36}$/);
        await submit();
        expect(save.mock.calls[1][0]).toEqual(first);
        await vi.waitFor(() => {
            expect(document.querySelector('[role="dialog"]')).toBeNull();
            expect(document.activeElement).toBe(trigger());
        });
        await openAction("Update property value");
        await act(async () => {
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            );
        });
        expect(save.mock.calls[2][0].requestId).not.toBe(first.requestId);
    });
});
