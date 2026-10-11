import {
    Sidebar,
    SidebarContent,
    SidebarHeader,
    SidebarProvider,
    SidebarTrigger,
} from "@repo/design-system/components/kumo/components/sidebar";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal("matchMedia", (media: string) => ({
        matches: media === "(max-width: 767px)",
        media,
        addEventListener() {},
        removeEventListener() {},
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

it("keeps mobile navigation out of the tab order until opened and exposes a named close action", async () => {
    await act(async () =>
        root.render(
            <SidebarProvider>
                <Sidebar>
                    <SidebarHeader>Stash</SidebarHeader>
                    <SidebarContent>
                        <a href="/accounts">Accounts</a>
                    </SidebarContent>
                </Sidebar>
                <SidebarTrigger />
            </SidebarProvider>,
        ),
    );
    expect(document.querySelector('a[href="/accounts"]')).toBeNull();
    const trigger = container.querySelector<HTMLButtonElement>("button");
    if (!trigger) throw new Error("Missing navigation trigger");
    await act(async () => trigger.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const titleId = dialog?.getAttribute("aria-labelledby");
    expect(titleId && document.getElementById(titleId)?.textContent).toBe(
        "Navigation",
    );
    expect(dialog?.querySelector('a[href="/accounts"]')).not.toBeNull();
    const close = dialog?.querySelector<HTMLButtonElement>(
        '[aria-label="Close navigation"]',
    );
    if (!close) throw new Error("Missing close action");
    await act(async () => close.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
});
