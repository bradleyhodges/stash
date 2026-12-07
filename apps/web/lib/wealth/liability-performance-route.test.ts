import { DomainError } from "@repo/database/query";
import { bundledRateHistory } from "@repo/database/wealth/rate-history";
import { beforeEach, expect, it, vi } from "vitest";

import { WealthAccessError } from "./security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    report: vi.fn(),
    rates: vi.fn(),
    preferences: vi.fn(),
}));
vi.mock("@repo/database/wealth/preferences", () => ({
    readWealthPreferences: mocks.preferences,
}));
vi.mock("@/lib/wealth/rate-history-server", () => ({
    loadRateHistory: mocks.rates,
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/wealth/liability-performance-read", () => ({
    readLiabilityPerformanceInputs: mocks.read,
}));
const { GET } = await import(
    "../../app/api/wealth/liabilities/performance/route"
);
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.preferences.mockResolvedValue({ useHistoricalRateScenarios: true });
    mocks.rates.mockResolvedValue({
        data: bundledRateHistory,
        source: "bundled",
    });
    mocks.read.mockResolvedValue({
        asOf: "2026-10-13",
        loans: [],
        observations: [],
        payments: [],
        monthlyExtras: {},
    });
});
it("requires authentication before reading financial inputs", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.rates).not.toHaveBeenCalled();
    expect(mocks.preferences).not.toHaveBeenCalled();
});
it("uses the session owner and prevents shared caching", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(mocks.read).toHaveBeenCalledWith("owner");
    expect(mocks.preferences).toHaveBeenCalledWith("owner");
    expect(mocks.rates).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(await response.json()).toMatchObject({
        asOf: "2026-10-13",
        loans: [],
        currencies: [],
    });
});
it("skips the historical rate feed when the owner opts out", async () => {
    mocks.preferences.mockResolvedValue({ useHistoricalRateScenarios: false });
    mocks.read.mockResolvedValue({
        asOf: "2026-10-13",
        observations: [],
        payments: [],
        monthlyExtras: {},
        loans: [
            {
                id: "00000000000000000000000001",
                name: "Variable home loan",
                currency: "AUD",
                type: "mortgage",
                rateType: "VARIABLE",
                repaymentType: "PRINCIPAL_AND_INTEREST",
                startBalance: 12000,
                effectiveBalance: 10000,
                interestRate: 6,
                configuredInterestRate: 6,
                paymentFrequencyKnown: true,
                minimumPayment: 500,
                frequency: "month",
                startDate: "2026-01-01",
            },
        ],
    });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(mocks.rates).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.loans[0]).toMatchObject({
        status: "projected",
        scenarios: null,
        rateEvidence: null,
        forecastRange: [],
        payoffDate: expect.any(String),
    });
    expect(body.loans[0].history.length).toBeGreaterThan(0);
    expect(body.loans[0].forecast.length).toBeGreaterThan(0);
});
it("does not silently ignore a failed preference read", async () => {
    mocks.preferences.mockRejectedValue(new Error("secret database error"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
    expect(mocks.rates).not.toHaveBeenCalled();
});

it("returns the dataset limit as an actionable response", async () => {
    const message = "Too many records for this view. Archive old records";
    mocks.read.mockRejectedValue(new DomainError(message, 422));

    const response = await GET();
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: message });
    expect(mocks.report).not.toHaveBeenCalled();
});
it("returns public liability IDs and does not expose raw financial inputs", async () => {
    mocks.read.mockResolvedValue({
        asOf: "2026-10-13",
        observations: [],
        payments: [],
        monthlyExtras: {},
        loans: [
            {
                id: "00000000000000000000000001",
                name: "Loan",
                currency: "AUD",
                type: "personal",
                startBalance: 1200,
                effectiveBalance: 1000,
                interestRate: 0,
                configuredInterestRate: 0,
                paymentFrequencyKnown: true,
                minimumPayment: 100,
                frequency: "month",
                startDate: "2026-01-01",
            },
        ],
    });
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(mocks.rates).toHaveBeenCalledOnce();
    expect(body.loans[0].id).toMatch(/^liability_/);
    expect(body.observations).toBeUndefined();
    expect(body.payments).toBeUndefined();
});
it("reports failures without exposing database details", async () => {
    mocks.read.mockRejectedValue(new Error("secret SQL diagnostics"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
    expect(mocks.report).toHaveBeenCalledWith(
        "liability_performance",
        expect.anything(),
    );
});
