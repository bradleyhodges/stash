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
vi.mock("@repo/database/market/read", () => ({ readMarketPrices: mocks.read }));

const { GET } = await import("../../app/api/wealth/market/route");
const { WealthAccessError } = await import("./security");

describe("cached Pro market prices", () => {
    beforeEach(() => vi.resetAllMocks());

    it.each([401, 403] as const)(
        "enforces %s access before reading the shared cache",
        async (status) => {
            mocks.user.mockRejectedValue(
                new WealthAccessError("Access denied", status),
            );
            const response = await GET();
            expect(response.status).toBe(status);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );

    it("returns exact recorded decimals and observation timestamps without shared HTTP caching", async () => {
        const prices = {
            source: "stash_pro",
            base: "USD",
            rates: [
                {
                    currency: "AUD",
                    rate: "1.50000000000000000001",
                    date: "2026-10-28",
                    asOf: "2026-10-28T00:00:00Z",
                },
                { currency: "NZD", rate: null, date: null, asOf: null },
            ],
            quotes: [
                {
                    kind: "crypto",
                    symbol: "BTC",
                    price: "100.1234567890123456789",
                    currency: "USD",
                    unit: "coin",
                    asOf: "2026-10-28T00:30:00Z",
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
        expect(mocks.read).toHaveBeenCalledExactlyOnceWith();
    });

    it("returns a safe failure when local cache storage is unavailable", async () => {
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockRejectedValue(
            new Error("sensitive database diagnostic"),
        );
        const response = await GET();
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
            error: "Market prices are temporarily unavailable",
        });
        expect(mocks.report).toHaveBeenCalledWith(
            "market_prices",
            expect.any(Error),
        );
    });
});
