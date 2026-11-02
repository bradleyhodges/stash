import { afterEach, describe, expect, it, vi } from "vitest";

import type { WealthState } from "./types";

const mocks = vi.hoisted(() => ({ query: vi.fn(), invalidate: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
    useQuery: mocks.query,
    useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "csrf-token" }),
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({ currency: "AUD" }),
}));
const { useWealth, useWealthCommand } = await import("./client");
interface QueryOptions {
    queryKey: readonly unknown[];
    queryFn: (context: { signal: AbortSignal }) => Promise<WealthState>;
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

describe("wealth scoped queries", () => {
    it("isolates page and scope caches and forwards scope with cancellation to the API", async () => {
        useWealth();
        useWealth(1, "portfolio");
        useWealth(2, "portfolio");
        const options = mocks.query.mock.calls.map(
            ([value]) => value as QueryOptions,
        );
        expect(options.map((value) => value.queryKey)).toEqual([
            ["wealth", 1, "all", "AUD"],
            ["wealth", 1, "portfolio", "AUD"],
            ["wealth", 2, "portfolio", "AUD"],
        ]);
        const fetch = vi
            .fn()
            .mockResolvedValue(
                new Response(JSON.stringify({ scope: "portfolio" })),
            );
        vi.stubGlobal("fetch", fetch);
        const signal = new AbortController().signal;
        expect(await options[2].queryFn({ signal })).toEqual({
            scope: "portfolio",
        });
        expect(fetch).toHaveBeenCalledWith(
            "/api/wealth?page=2&limit=100&scope=portfolio",
            { signal, cache: "no-store" },
        );
    });

    it("invalidates every scope after a successful command", async () => {
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue(
                    new Response(JSON.stringify({ success: true })),
                ),
        );
        await useWealthCommand()({
            action: "snapshot.create",
            date: "2026-10-18",
            requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
        });
        expect(mocks.invalidate).toHaveBeenCalledWith({ queryKey: ["wealth"] });
    });
});
