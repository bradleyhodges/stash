import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    from: vi.fn(),
    select: vi.fn(),
    eq: vi.fn(),
    abortSignal: vi.fn(),
    maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: async () => mocks,
}));
vi.mock("@repo/database/transaction", () => ({}));
const { readWealthPreferences } = await import(
    "@repo/database/wealth/preferences"
);
beforeEach(() => {
    vi.resetAllMocks();
    for (const method of [
        mocks.from,
        mocks.select,
        mocks.eq,
        mocks.abortSignal,
    ])
        method.mockReturnValue(mocks);
});
it("defaults to enabled when the owner has no preference row", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await readWealthPreferences("owner")).toEqual({
        useHistoricalRateScenarios: true,
    });
    expect(mocks.eq).toHaveBeenCalledWith("user", "owner");
    expect(mocks.select).toHaveBeenCalledWith(
        "use_historical_loan_rate_scenarios",
    );
    expect(mocks.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
});
it.each([true, false])(
    "preserves an explicit saved value of %s",
    async (value) => {
        mocks.maybeSingle.mockResolvedValue({
            data: { use_historical_loan_rate_scenarios: value },
            error: null,
        });
        expect(await readWealthPreferences("owner")).toEqual({
            useHistoricalRateScenarios: value,
        });
    },
);
it("does not mistake a database failure for the enabled default", async () => {
    mocks.maybeSingle.mockResolvedValue({
        data: null,
        error: { code: "42703" },
    });
    await expect(readWealthPreferences("owner")).rejects.toThrow(
        "database_42703",
    );
});
