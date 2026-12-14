import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PlanningTabs } from "@/app/components/wealth/planning/tabs";

let ready: Promise<void>;

// Hold the lazy imports until the live region and inert sample can be inspected
vi.mock("@/app/components/wealth/planning/fire", async () => {
    await ready;
    return { FireSection: () => <p>Loaded calculator</p> };
});
vi.mock("@/app/components/wealth/planning/loan", async () => {
    await ready;
    return { LoanSection: () => <p>Loaded calculator</p> };
});

it.each([
    { tab: "fire", label: "Loading financial independence calculator…" },
    { tab: "loan", label: "Loading loan payoff calculator…" },
])(
    "announces the $tab calculator only while it loads",
    async ({ tab, label }) => {
        history.replaceState({}, "", `/planning#${tab}`);
        const host = document.createElement("div");
        const root = createRoot(host);
        let finish: () => void = vi.fn();
        ready = new Promise<void>((resolve) => {
            finish = resolve;
        });

        try {
            await act(async () =>
                root.render(<PlanningTabs>{null}</PlanningTabs>),
            );
            const status = host.querySelector('[role="status"]');
            expect(status?.querySelector("[skullet-status]")?.textContent).toBe(
                label,
            );
            expect(status?.closest("[inert]")).toBeNull();

            // Resolved forms must stay outside the live region when the fallback unmounts
            await act(async () => {
                finish();
                await vi.dynamicImportSettled();
            });
            expect(host.textContent).toContain("Loaded calculator");
            expect(host.querySelector('[role="status"]')).toBeNull();
        } finally {
            finish();
            await act(async () => root.unmount());
        }
    },
);
