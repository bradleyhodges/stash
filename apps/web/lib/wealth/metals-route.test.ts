import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/wealth/metals/read", () => ({
    readMetalPrices: mocks.read,
}));
const { GET: readPrices } = await import("../../app/api/wealth/metals/route");
const { WealthAccessError } = await import("./security");

/** Exercise the route with a real URL, including optional saved-record currencies. */
const GET = (currency?: string) =>
    readPrices(
        new Request(
            `https://stash.test/api/wealth/metals${currency === undefined ? "" : `?currency=${encodeURIComponent(currency)}`}`,
        ),
    );

describe("cached metal prices", () => {
    beforeEach(() => vi.resetAllMocks());
    it("requires authentication before reading the shared cache", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        const response = await GET();
        expect(response.status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("returns the instance currency and saved prices without shared HTTP caching", async () => {
        const prices = {
            currency: "AUD",
            prices: [
                {
                    type: "gold",
                    pricePerGram: 150,
                    priceDate: "2026-10-13",
                    observedAt: "2026-10-12T23:00:00.000Z",
                },
            ],
        };
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockResolvedValue(prices);
        const response = await GET();
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(prices);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("vary")).toBe("Cookie");
        expect(mocks.read).toHaveBeenCalledExactlyOnceWith(undefined);
    });
    it("returns empty cache data so the editor can offer a manual estimate", async () => {
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockResolvedValue({ currency: "AUD", prices: [] });
        expect(await (await GET()).json()).toEqual({
            currency: "AUD",
            prices: [],
        });
    });
    it.each(["AUD", "NZD", "USD"])(
        "reads cached %s quotes for a saved holding",
        async (currency) => {
            mocks.read.mockResolvedValue({ currency, prices: [] });
            const response = await GET(currency);
            expect(response.status).toBe(200);
            expect(await response.json()).toEqual({ currency, prices: [] });
            expect(mocks.read).toHaveBeenCalledExactlyOnceWith(currency);
        },
    );
    it.each(["", "usd", "US", "USDD", "USD' OR true"])(
        "rejects an invalid currency parameter %j before any cache query",
        async (currency) => {
            expect((await GET(currency)).status).toBe(400);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );
    it("reports failures without exposing database diagnostics", async () => {
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockRejectedValue(
            new Error("sensitive database diagnostic"),
        );
        const response = await GET();
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("sensitive");
        expect(mocks.report).toHaveBeenCalledWith(
            "metal_prices",
            expect.anything(),
        );
    });
});
