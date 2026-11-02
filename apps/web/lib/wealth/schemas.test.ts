import { describe, expect, it } from "vitest";

import { wealthCommandSchema, wealthPaginationSchema } from "./schemas";

const requestId = "66b60f01-2c29-481b-826f-92b91f701b30";
const loan = (index: number) => `liability_01M4QMYT73B7FANB0FQAXJ26C${index}`;
const asset = {
    kind: "property",
    name: "Home",
    currency: "AUD",
    purchaseValue: 1,
    currentValue: 2,
    valuationDate: "2026-10-09",
    isPrimaryResidence: true,
};
const create = {
    action: "asset.create",
    requestId,
    asset,
    finance: { mode: "outright" },
};
describe("wealth validation", () => {
    it("rejects silent rounding of trade units and prices", () => {
        const trade = {
            action: "investment.trade",
            requestId,
            symbol: "TEST",
            name: "Test",
            type: "etf",
            currency: "AUD",
            side: "buy",
            units: 1,
            price: 10,
            fees: 0,
            date: "2026-10-09",
        };
        for (const units of [1.000000004, 0.000000001, 1.000000009]) {
            expect(
                wealthCommandSchema.safeParse({ ...trade, units }).success,
            ).toBe(false);
        }
        for (const units of [0.00000001, 1.23456789, 999999999]) {
            expect(
                wealthCommandSchema.safeParse({ ...trade, units }).success,
            ).toBe(true);
        }
        expect(
            wealthCommandSchema.safeParse({ ...trade, price: 1.000000004 })
                .success,
        ).toBe(false);
    });
    it("accepts concrete workflows and rejects caller-supplied ownership", () => {
        expect(wealthCommandSchema.safeParse(create).success).toBe(true);
        expect(
            wealthCommandSchema.safeParse({ ...create, userId: "another-user" })
                .success,
        ).toBe(false);
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: { ...asset, user: "another-user" },
            }).success,
        ).toBe(false);
    });
    it("rejects impossible dates, invalid currency, imprecise and non-finite money", () => {
        for (const currentValue of [-1, NaN, Infinity, 0.001, 1.00001]) {
            expect(
                wealthCommandSchema.safeParse({
                    ...create,
                    asset: { ...asset, currentValue },
                }).success,
            ).toBe(false);
        }
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: { ...asset, currentValue: 12.34 },
            }).success,
        ).toBe(true);
        for (const valuationDate of [
            "2026-02-30",
            "09/10/2026",
            "2026-10-09T00:00:00Z",
        ]) {
            expect(
                wealthCommandSchema.safeParse({
                    ...create,
                    asset: { ...asset, valuationDate },
                }).success,
            ).toBe(false);
        }
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                asset: { ...asset, currency: "aud" },
            }).success,
        ).toBe(false);
    });
    it("permits property split loans but rejects duplicate and vehicle split links", () => {
        const finance = {
            mode: "existing",
            liabilityIds: [loan(1), loan(2)],
        };
        expect(
            wealthCommandSchema.safeParse({ ...create, finance }).success,
        ).toBe(true);
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                finance,
                asset: { ...asset, kind: "vehicle" },
            }).success,
        ).toBe(false);
        expect(
            wealthCommandSchema.safeParse({
                ...create,
                finance: { ...finance, liabilityIds: [loan(1), loan(1)] },
            }).success,
        ).toBe(false);
    });
    it("accepts four distinct property loans and rejects a fifth on create and update", () => {
        for (const count of [4, 5]) {
            const liabilityIds = Array.from({ length: count }, (_, i) =>
                loan(i),
            );
            const created = wealthCommandSchema.safeParse({
                ...create,
                finance: { mode: "existing", liabilityIds },
            });
            const updated = wealthCommandSchema.safeParse({
                action: "asset.update",
                id: "property_01M4QMYT73B7FANB0FQAXJ26CM",
                asset,
                liabilityIds,
                requestId,
            });
            expect(created.success).toBe(count === 4);
            expect(updated.success).toBe(count === 4);
        }
    });
    it("bounds contribution tax and distribution withholding", () => {
        expect(
            wealthCommandSchema.safeParse({
                action: "super.contribution",
                requestId,
                accountId: "super_01M4QMYT73B7FANB0FQAXJ26CM",
                type: "employer",
                amount: 100,
                tax: 101,
                date: "2026-10-09",
            }).success,
        ).toBe(false);
        expect(
            wealthCommandSchema.safeParse({
                action: "investment.dividend",
                requestId,
                holdingId: "holding_01M4QMYT73B7FANB0FQAXJ26CM",
                amount: 100,
                franking: 30,
                withheld: 101,
                date: "2026-10-09",
            }).success,
        ).toBe(false);
    });
    it("requires retry keys and explicit pagination bounds", () => {
        expect(
            wealthCommandSchema.safeParse({ ...create, requestId: undefined })
                .success,
        ).toBe(false);
        expect(wealthPaginationSchema.parse({})).toEqual({
            page: 1,
            limit: 100,
        });
        expect(
            wealthPaginationSchema.safeParse({ page: "0", limit: "201" })
                .success,
        ).toBe(false);
    });
});
