import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { WhatsNewAutoOpen } from "../../app/components/settings/application/whats-new/auto-open";
import { WHATS_NEW_KEY } from "../../app/hooks/queries/useWhatsNew";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture" }),
}));
vi.mock("@/lib/releaseNotes", () => ({
    RELEASE_NOTES: [],
    selectAutoOpen: (_notes: unknown, running: string, seen: string) =>
        running === seen
            ? null
            : { lead: [], patches: [], earlier: [], since: null },
}));
vi.mock("../../app/components/settings/application/whats-new/dialog", () => ({
    WhatsNewDialog: ({
        onOpenChange,
        dismissing,
    }: {
        onOpenChange: (open: boolean) => void;
        dismissing: boolean;
    }) => (
        <button
            type="button"
            disabled={dismissing}
            onClick={() => onOpenChange(false)}
        >
            Got it
        </button>
    ),
}));
afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

it("keeps failed dismissals retryable and updates cached state only after saving", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const client = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    const initial = { runningVersion: "4.3.0", lastSeenVersion: "legacy" };
    client.setQueryData(WHATS_NEW_KEY, initial);
    const request = vi
        .fn()
        .mockResolvedValueOnce(
            new Response(JSON.stringify({ error: "Try again" }), {
                status: 503,
            }),
        )
        .mockResolvedValueOnce(
            new Response(
                JSON.stringify({ ...initial, lastSeenVersion: "4.3.0" }),
            ),
        );
    vi.stubGlobal("fetch", request);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
    try {
        await act(async () =>
            root.render(
                <QueryClientProvider client={client}>
                    <WhatsNewAutoOpen />
                </QueryClientProvider>,
            ),
        );
        await act(async () => {
            container.querySelector("button")?.click();
            await settle();
        });
        expect(container.querySelector("button")).not.toBeNull();
        expect(toastError).toHaveBeenCalledWith("Try again");
        expect(client.getQueryData(WHATS_NEW_KEY)).toEqual(initial);
        await act(async () => {
            container.querySelector("button")?.click();
            await settle();
        });
        expect(container.querySelector("button")).toBeNull();
        expect(client.getQueryData(WHATS_NEW_KEY)).toEqual({
            ...initial,
            lastSeenVersion: "4.3.0",
        });
        expect(request.mock.calls[0]).toEqual([
            "/api/whats-new",
            { method: "POST", headers: { "x-portal-csrf-token": "fixture" } },
        ]);
    } finally {
        await act(async () => root.unmount());
        client.clear();
        container.remove();
    }
});
