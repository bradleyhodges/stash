import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { PaymentDayNotice } from "../../app/components/wealth/bills/payment-day";

it("renders holiday guidance, unconfigured location and request failure without changing the payment", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    try {
        request.mockResolvedValue(
            new Response(
                JSON.stringify({
                    day: {
                        date: "2026-12-25",
                        holidays: [{ name: "Christmas Day", type: "public" }],
                        weekend: false,
                        nextBusinessDay: "2026-12-29",
                    },
                }),
            ),
        );
        await act(async () => {
            root.render(
                <QueryClientProvider client={client}>
                    <PaymentDayNotice date="2026-12-25" />
                </QueryClientProvider>,
            );
        });
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30));
        });
        expect(container.textContent).toContain("Christmas Day");
        expect(container.textContent).toContain(
            "scheduled date has not changed",
        );
        expect(request.mock.calls[0][0]).toBe(
            "/api/calendar/payment-day?date=2026-12-25",
        );
        await act(async () => {
            client.setQueryData(["payment-day", "2026-12-25"], { day: null });
        });
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30));
        });
        expect(container.textContent).toContain("Set your country and region");
        request.mockRejectedValue(new Error("offline"));
        await act(async () => {
            await client.refetchQueries({ queryKey: ["payment-day"] });
        });
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30));
        });
        expect(container.textContent).toContain(
            "Holiday information is unavailable",
        );
    } finally {
        await act(async () => root.unmount());
        client.clear();
        container.remove();
        vi.unstubAllGlobals();
    }
});
