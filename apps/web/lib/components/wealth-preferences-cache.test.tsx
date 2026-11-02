import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSaveWealthPreferences } from "../wealth/preferences";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "test-csrf-token" }),
}));
let root: Root;
let container: HTMLDivElement;
let cache: QueryClient;
let save: ReturnType<typeof useSaveWealthPreferences>;
const fetchMock = vi.fn();
const preferenceKey = ["wealth", "preferences"];
const performanceKey = ["wealth", "liability-performance"];
function Harness() {
    save = useSaveWealthPreferences();

    return null;
}
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    cache.setQueryData(preferenceKey, { useHistoricalRateScenarios: true });
    cache.setQueryData(performanceKey, { loans: [] });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <Harness />
            </QueryClientProvider>,
        ),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
    vi.unstubAllGlobals();
});
it("updates the saved preference and marks existing forecasts stale", async () => {
    fetchMock.mockResolvedValue(
        Response.json({ useHistoricalRateScenarios: false }),
    );
    await act(async () => {
        await save({ useHistoricalRateScenarios: false });
    });
    expect(fetchMock).toHaveBeenCalledWith(
        "/api/wealth/preferences",
        expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ useHistoricalRateScenarios: false }),
            headers: expect.objectContaining({
                "x-portal-csrf-token": "test-csrf-token",
            }),
        }),
    );
    expect(cache.getQueryData(preferenceKey)).toEqual({
        useHistoricalRateScenarios: false,
    });
    expect(cache.getQueryState(performanceKey)?.isInvalidated).toBe(true);
});
it("leaves cached preferences and charts intact after a failed save", async () => {
    fetchMock.mockResolvedValue(
        Response.json({ error: "Unavailable" }, { status: 503 }),
    );
    await expect(save({ useHistoricalRateScenarios: false })).rejects.toThrow(
        "could not be saved",
    );
    expect(cache.getQueryData(preferenceKey)).toEqual({
        useHistoricalRateScenarios: true,
    });
    expect(cache.getQueryState(performanceKey)?.isInvalidated).toBe(false);
});
