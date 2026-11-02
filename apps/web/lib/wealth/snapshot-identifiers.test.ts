import {
    privateWealthState,
    publicWealthState,
} from "@repo/database/records/wire/wealth";
import type { WealthSnapshotDetails } from "@repo/database/wealth/snapshot-details";
import {
    DEFAULT_PLANNING_SETTINGS,
    type Snapshot,
    type WealthCollection,
    type WealthState,
} from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

const id = (value: number) => value.toString().padStart(26, "0");
const snapshot: Snapshot = {
    id: id(1),
    date: "2026-11-01",
    currency: "AUD",
    assets: 680000.25,
    liabilities: 200000.5,
    super: 90000.75,
    excludedCurrencies: ["USD"],
    incomplete: true,
};
const details: WealthSnapshotDetails = {
    version: 1,
    assets: (["property", "vehicle", "other"] as const).map((kind, index) => ({
        id: id(index + 2),
        kind,
        name: `Saved ${kind} name`,
        currency: "AUD",
        purchaseValue: 5000.25 + index,
        currentValue: 6000.75 + index,
        valuationDate: "2026-10-31",
        isPrimaryResidence: kind === "property",
        otherType: kind === "other" ? "gold" : null,
        quantityGrams: kind === "other" ? 31.1 : null,
    })),
    accounts: [
        {
            id: id(5),
            name: "Saved bank account",
            currency: "USD",
            type: "loan",
            balance: null,
            observedAt: "2026-10-30T08:00:00Z",
            freshness: "stale",
            includedInTotals: false,
        },
    ],
    holdings: [
        {
            id: id(6),
            name: "Saved fund",
            currency: "AUD",
            symbol: "ETF",
            type: "etf",
            units: 2.5,
            currentPrice: 12.5,
            currentValue: 31.25,
            priceDate: "2026-10-29",
        },
    ],
    superAccounts: [
        {
            id: id(7),
            name: "Saved super fund",
            currency: "AUD",
            balance: 90000.75,
            balanceDate: "2026-10-28",
        },
    ],
    liabilities: [
        {
            id: id(8),
            name: "Saved mortgage",
            currency: "AUD",
            type: "mortgage",
            balance: 200000.5,
            startBalance: 300000,
            interestRate: 5.75,
            repaymentAmount: 1600,
            repaymentFrequency: "month",
            startDate: "2020-01-01",
            endDate: "2050-01-01",
            nextPaymentDate: "2026-11-15",
            rateType: "VARIABLE",
            repaymentType: "PRINCIPAL_AND_INTEREST",
            balanceSource: "bank",
            linkedAccountId: id(5),
            observedAt: "2026-10-30T08:00:00Z",
        },
        {
            id: id(9),
            name: "Saved private loan",
            currency: "AUD",
            type: "personal",
            balance: 250,
            startBalance: 1000,
            interestRate: null,
            repaymentAmount: null,
            repaymentFrequency: null,
            startDate: null,
            endDate: null,
            nextPaymentDate: null,
            rateType: null,
            repaymentType: null,
            balanceSource: "manual",
            linkedAccountId: null,
            observedAt: null,
        },
    ],
};

function stateWithSnapshots(snapshots: Snapshot[]): WealthState {
    const collections: Pick<WealthState, WealthCollection> = {
        assets: [],
        liabilities: [],
        accounts: [],
        budgets: [],
        holdings: [],
        trades: [],
        dividends: [],
        superAccounts: [],
        superContributions: [],
        goals: [],
        snapshots,
        liabilityPayments: [],
        valuations: [],
    };

    return {
        ...collections,
        planning: DEFAULT_PLANNING_SETTINGS,
        reportingCurrency: "AUD",
        summary: {
            assets: 0,
            liabilities: 0,
            super: 0,
            netWorth: 0,
            investable: 0,
            excludedCurrencies: [],
            incomplete: false,
            missingBalances: 0,
        },
        pagination: Object.fromEntries(
            Object.entries(collections).map(([key, rows]) => [
                key,
                {
                    page: 1,
                    limit: 100,
                    total: rows.length,
                    hasMore: false,
                },
            ]),
        ) as WealthState["pagination"],
    };
}

describe("monthly snapshot public identifiers", () => {
    it("round-trips every saved record and linked account without changing the saved values", () => {
        const saved = {
            ...snapshot,
            captureKind: "monthly" as const,
            capturedAt: "2026-10-31T16:15:00Z",
            details,
        };
        const original = stateWithSnapshots([saved]);
        const unchanged = structuredClone(original);
        const encoded = publicWealthState(original);
        const expectedDetails = structuredClone(details);
        expectedDetails.assets[0].id = `property_${id(2)}`;
        expectedDetails.assets[1].id = `vehicle_${id(3)}`;
        expectedDetails.assets[2].id = `asset_${id(4)}`;
        expectedDetails.accounts[0].id = `account_${id(5)}`;
        expectedDetails.holdings[0].id = `holding_${id(6)}`;
        expectedDetails.superAccounts[0].id = `super_${id(7)}`;
        expectedDetails.liabilities[0].id = `liability_${id(8)}`;
        expectedDetails.liabilities[0].linkedAccountId = `account_${id(5)}`;
        expectedDetails.liabilities[1].id = `liability_${id(9)}`;

        expect(encoded.snapshots[0]).toEqual({
            ...saved,
            id: `snapshot_${id(1)}`,
            details: expectedDetails,
        });
        expect(original).toEqual(unchanged);
        expect(privateWealthState(encoded)).toEqual(unchanged);
        expect(publicWealthState(encoded)).toEqual(encoded);
    });

    it.each([undefined, null])(
        "preserves legacy snapshots with details %s",
        (value) => {
            const saved =
                value === undefined
                    ? snapshot
                    : { ...snapshot, details: value };
            const original = stateWithSnapshots([saved]);
            const encoded = publicWealthState(original);
            expect(encoded.snapshots).toEqual([
                { ...saved, id: `snapshot_${id(1)}` },
            ]);
            expect(Object.hasOwn(encoded.snapshots[0], "details")).toBe(
                value !== undefined,
            );
            expect(privateWealthState(encoded)).toEqual(original);
        },
    );
});
