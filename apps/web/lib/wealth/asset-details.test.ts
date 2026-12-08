import { describe, expect, it, vi } from "vitest";

import { wealthCommandSchema } from "./schemas";

vi.mock("server-only", () => ({}));

const create = {
    action: "asset.create",
    requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
    finance: { mode: "outright" },
    asset: {
        kind: "vehicle",
        name: "Daily driver",
        currency: "AUD",
        purchaseValue: 100,
        currentValue: 100,
        valuationDate: "2026-10-09",
        isPrimaryResidence: false,
    },
};
describe("asset detail input contracts", () => {
    it("retains old callers and accepts bounded, nullable vehicle details", () => {
        expect(wealthCommandSchema.safeParse(create).success).toBe(true);
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: {
                    ...create.asset,
                    vehicle: {
                        make: "Kia",
                        modelYear: 2024,
                        vin: null,
                        averageAnnualKms: 0,
                        condition: 10,
                    },
                },
            }).success,
        ).toBe(true);
    });
    it.each([
        { modelYear: 2024.5 },
        { buildYear: 9999 },
        { averageAnnualKms: -1 },
        { addedValueAccessories: 0.001 },
        { condition: 0 },
        { condition: 11 },
        { condition: 1.5 },
        { owner: "foreign" },
    ])("rejects invalid vehicle input %j", (vehicle) => {
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: { ...create.asset, vehicle },
            }).success,
        ).toBe(false);
    });
    it("rejects submitted vehicle images above the size limit", () => {
        const result = wealthCommandSchema.safeParse({
            ...create,
            asset: { ...create.asset, vehicle: { image: "a".repeat(16_385) } },
        });

        expect(result).toMatchObject({
            success: false,
            error: { issues: [{ path: ["asset", "vehicle", "image"] }] },
        });
    });

    it("rejects details for a different asset kind and backwards occupancy dates", () => {
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: { ...create.asset, property: { addressCity: "Perth" } },
            }).success,
        ).toBe(false);
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: {
                    ...create.asset,
                    kind: "property",
                    property: {
                        moveInDate: "2026-10-09",
                        moveOutDate: "2026-10-08",
                    },
                },
            }).success,
        ).toBe(false);
    });
    it("normalizes cleared text without treating a zero as missing", () => {
        const parsed = wealthCommandSchema.parse({
            ...create,
            asset: {
                ...create.asset,
                vehicle: { colour: "  ", make: " Kia ", averageAnnualKms: 0 },
            },
        });
        if (parsed.action !== "asset.create") throw new Error("Wrong action");
        expect(parsed.asset.vehicle).toEqual({
            colour: null,
            make: "Kia",
            averageAnnualKms: 0,
        });
    });
});
