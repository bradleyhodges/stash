import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { wealthCommandSchema } from "@repo/shared/wealth/schemas";

const command = (property: object) => ({
    requestId: randomUUID(),
    action: "asset.create",
    finance: { mode: "outright" },
    asset: {
        kind: "property",
        name: "Home",
        currency: "AUD",
        purchaseValue: 100,
        currentValue: 100,
        valuationDate: null,
        isPrimaryResidence: true,
        property,
    },
});

test("property automation inputs accept explicit country and opt-in but reject read-only metadata", () => {
    assert.equal(
        wealthCommandSchema.safeParse(
            command({
                countryCode: "AU",
                automaticValuation: true,
                realestatePropertyId: "address-1",
            }),
        ).success,
        true,
    );
    for (const countryCode of ["au", "AUS", "", " AU"])
        assert.equal(
            wealthCommandSchema.safeParse(command({ countryCode })).success,
            false,
        );
    assert.equal(
        wealthCommandSchema.safeParse(command({ valuationSync: {} })).success,
        false,
    );
});

import { propertyValueResponseSchema } from "@repo/shared/wealth/property-valuations";
import { propertyAsset } from "../wealth/read";
import type { PropertyRow } from "../wealth/rows";

const quote = {
    apiVersion: "1",
    addressId: "address-1",
    currency: "AUD",
    lastUpdated: "2028-01-30",
    lowRangeValue: 800000,
    midRangeValue: 900000,
    highRangeValue: 1000000,
    confidenceLevel: "medium",
    checkedAt: "2028-01-31T12:30:00Z",
};

test("property read model exposes compatible defaults and synchronization metadata", () => {
    const row = {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        loan1_linked_liability: null,
        loan2_linked_liability: null,
        loan3_linked_liability: null,
        loan4_linked_liability: null,
        cover_photo_path: null,
    } as PropertyRow;
    const property = propertyAsset(row).property;
    assert.equal(property?.countryCode, null);
    assert.equal(property?.automaticValuation, false);
    assert.deepEqual(property?.valuationSync, {
        lastCheckedAt: null,
        nextCheckAt: null,
        lastErrorCode: null,
        estimate: null,
    });
});

test("hosted valuation contract rejects incomplete dates, unsafe money and unordered ranges", () => {
    assert.equal(propertyValueResponseSchema.safeParse(quote).success, true);
    for (const invalid of [
        { lastUpdated: "2028-02-30" },
        { lastUpdated: "2028-01" },
        { lastUpdated: "2028-02-02" },
        { checkedAt: "2028-01-31" },
        { midRangeValue: 0 },
        { midRangeValue: 10.2 },
        { midRangeValue: Number.MAX_SAFE_INTEGER + 1 },
        { lowRangeValue: 950000 },
        { confidenceLevel: "unknown" },
        { currency: "USD" },
    ])
        assert.equal(
            propertyValueResponseSchema.safeParse({ ...quote, ...invalid })
                .success,
            false,
        );
});

test("provider calendar accepts Sydney's next day during both daylight saving and standard time", () => {
    for (const [checkedAt, lastUpdated] of [
        ["2026-11-04T14:00:00Z", "2026-11-05"],
        ["2026-07-04T14:30:00Z", "2026-07-05"],
    ])
        assert.equal(
            propertyValueResponseSchema.safeParse({
                ...quote,
                checkedAt,
                lastUpdated,
            }).success,
            true,
        );
});

import { nextPropertyValuationCheck } from "../wealth/property-valuations";

test("calendar-month scheduling clamps leap years and preserves UTC check times", () => {
    for (const [from, to] of [
        ["2027-01-31T12:30:00Z", "2027-02-28T12:30:00.000Z"],
        ["2028-01-31T12:30:00Z", "2028-02-29T12:30:00.000Z"],
        ["2028-03-31T12:30:00Z", "2028-04-30T12:30:00.000Z"],
        ["2028-12-31T12:30:00Z", "2029-01-31T12:30:00.000Z"],
    ])
        assert.equal(
            nextPropertyValuationCheck(new Date(from)).toISOString(),
            to,
        );
});

test("provider address references accept the full hosted 256-character contract", () => {
    assert.equal(
        wealthCommandSchema.safeParse(
            command({ realestatePropertyId: "a".repeat(256) }),
        ).success,
        true,
    );
    assert.equal(
        propertyValueResponseSchema.safeParse({
            ...quote,
            addressId: "A".repeat(256),
        }).success,
        true,
    );
});
