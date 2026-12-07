import {
    onlineManager,
    QueryClient,
    QueryClientProvider,
} from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { AboutVars } from "@/app/components/settings/application/about/variables";
import { VersionStatus } from "@/app/components/settings/application/version-status";
import {
    MAINTENANCE_EVENT,
    MaintenanceProvider,
} from "@/app/hooks/use-maintenance-mode";

afterEach(() => {
    onlineManager.setOnline(true);
    vi.unstubAllGlobals();
});

it.each(["plain", "failure", "json", "malformed"])(
    "loads About fields after a %s health response",
    async (health) => {
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        const request = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).endsWith("/health")) {
                if (health === "json")
                    return Response.json({ mode: "ready", db: true });
                if (health === "malformed") return Response.json(null);

                return new Response(health === "plain" ? "OK" : "Bad Gateway", {
                    status: health === "plain" ? 200 : 502,
                });
            }

            return Response.json(
                String(input).endsWith("/version")
                    ? { installedVersion: "1.0.0", status: "disabled" }
                    : { storageDirectory: "/storage", logsDirectory: "/logs" },
            );
        });
        vi.stubGlobal("fetch", request);
        const client = new QueryClient();
        const container = document.createElement("div");
        const root = createRoot(container);
        const render = (show: boolean) =>
            root.render(
                <MaintenanceProvider>
                    <QueryClientProvider client={client}>
                        {show && (
                            <>
                                <VersionStatus enabled={false} />
                                <AboutVars />
                            </>
                        )}
                    </QueryClientProvider>
                </MaintenanceProvider>,
            );
        try {
            await act(async () => render(false));
            await act(async () => render(true));
            await vi.waitFor(() => {
                expect(container.textContent).toContain("1.0.0");
                expect(container.textContent).toContain("/storage");
                expect(container.textContent).toContain("/logs");
                expect(container.textContent).not.toContain("Loading");
            });
        } finally {
            await act(async () => root.unmount());
            client.clear();
        }
    },
);

it("pauses on confirmed maintenance and resumes when health recovers", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    let mode = "maintenance";
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ mode })),
    );
    const root = createRoot(document.createElement("div"));
    try {
        await act(async () =>
            root.render(
                <MaintenanceProvider>
                    <span />
                </MaintenanceProvider>,
            ),
        );
        expect(onlineManager.isOnline()).toBe(false);
        mode = "ready";
        await act(async () => {
            globalThis.dispatchEvent(new Event(MAINTENANCE_EVENT));
        });
        expect(onlineManager.isOnline()).toBe(true);
    } finally {
        await act(async () => root.unmount());
    }
});
