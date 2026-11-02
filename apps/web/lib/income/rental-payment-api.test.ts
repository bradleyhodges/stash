import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { WealthAccessError } from "@/lib/wealth/security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    preference: vi.fn(),
    report: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/income/rental-payment-read", () => ({
    readRentalPaymentStatuses: mocks.read,
}));
vi.mock("@repo/notifications/store", () => ({ preference: mocks.preference }));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));

import { GET } from "../../app/api/income/rental-payments/route";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const request = (ids = `rental_${id}`) =>
    new NextRequest(`https://stash.test/api/income/rental-payments?ids=${ids}`);
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("signed-in-owner");
    mocks.preference.mockResolvedValue({
        config: { timezone: "Pacific/Honolulu" },
    });
    mocks.read.mockResolvedValue([
        {
            rentalId: id,
            payments: [
                {
                    source: {
                        provider: "stripe",
                        connectionId: id,
                        transactionId: id,
                    },
                    date: "2026-10-01",
                    amount: 500,
                    description: "Rent",
                },
            ],
        },
    ]);
});
it("requires sign-in before reading private rent status", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET(request())).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
});
it("rejects raw, foreign-kind and over-limit identifiers", async () => {
    for (const ids of [
        id,
        `property_${id}`,
        Array(101).fill(`rental_${id}`).join(","),
    ])
        expect((await GET(request(ids))).status).toBe(400);
    expect(mocks.read).not.toHaveBeenCalled();
});
it("passes only the signed-in owner and personal timezone and shapes all source identifiers", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.read).toHaveBeenCalledWith(
        "signed-in-owner",
        expect.objectContaining({
            rentalIds: [id],
            timezone: "Pacific/Honolulu",
            signal: expect.any(AbortSignal),
        }),
    );
    expect(await response.json()).toMatchObject({
        statuses: [
            {
                rentalId: `rental_${id}`,
                payments: [
                    {
                        source: {
                            provider: "stripe",
                            connectionId: `connection_${id}`,
                            transactionId: `txn_${id}`,
                        },
                    },
                ],
            },
        ],
    });
});
it("returns an observable safe failure instead of a fabricated paid status", async () => {
    mocks.read.mockRejectedValue(new Error("private database query details"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain(
        "private database query details",
    );
    expect(mocks.report).toHaveBeenCalledWith(
        "rental_payment_status",
        expect.anything(),
    );
});
