import {
    snapshotDetails,
    snapshotDetailsSchema,
} from "@repo/database/wealth/snapshot-details";
import type {
    Asset,
    BankAccount,
    Liability,
} from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

describe("monthly wealth detail", () => {
    it("preserves half-cent investment values before display rounding", () => {
        const details = snapshotDetails({
            assets: [],
            accounts: [],
            liabilities: [],
            superAccounts: [],
            holdings: [
                {
                    id: "holding",
                    name: "Fund",
                    symbol: "ETF",
                    type: "etf",
                    currency: "AUD",
                    units: 7379.005,
                    currentPrice: 1,
                    priceDate: "2026-11-01",
                },
            ],
        });
        expect(details.holdings[0].currentValue).toBe(7379.005);
        expect(
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency: "AUD",
            }).format(details.holdings[0].currentValue),
        ).toBe("$7,379.01");
    });
    it("freezes financial values and resolved loan terms without personal/provider fields or budget items", () => {
        const asset: Asset = {
            id: "asset",
            kind: "property",
            name: "Home",
            currency: "AUD",
            purchaseValue: 400000,
            currentValue: 600000,
            valuationDate: "2026-11-01",
            isPrimaryResidence: true,
            liabilityIds: ["loan"],
            property: {
                addressLine1: "Private street",
                addressLine2: null,
                addressCity: null,
                addressState: null,
                addressPostcode: null,
                moveInDate: null,
                moveOutDate: null,
                realestatePropertyId: null,
            },
        };
        const account: BankAccount = {
            id: "bank",
            name: "Home loan",
            type: "loan",
            currency: "AUD",
            balance: -200000,
            number: "PRIVATE",
            institution: "Bank",
            freshness: "fresh",
            observedAt: "2026-10-31T18:00:00Z",
        };
        const liability: Liability = {
            id: "loan",
            name: "Mortgage",
            type: "mortgage",
            currency: "AUD",
            startBalance: 300000,
            currentBalance: 250000,
            effectiveBalance: 200000,
            interestRate: 5.75,
            startDate: "2020-01-01",
            endDate: "2050-01-01",
            minimumPayment: 1600,
            frequency: "month",
            linkedAccountId: "bank",
            balanceSource: "bank",
            bankObservedAt: account.observedAt,
            bankFreshness: "fresh",
            rateType: "VARIABLE",
            repaymentType: "PRINCIPAL_AND_INTEREST",
        };
        const details = snapshotDetails({
            assets: [asset],
            accounts: [account],
            liabilities: [liability],
            holdings: [
                {
                    id: "holding",
                    name: "Fund",
                    symbol: "ETF",
                    type: "etf",
                    currency: "AUD",
                    units: 0.1,
                    currentPrice: 0.2,
                    priceDate: "2026-11-01",
                },
            ],
            superAccounts: [
                {
                    id: "super",
                    name: "Retirement",
                    currency: "AUD",
                    balance: 90000,
                    balanceDate: "2026-10-30",
                },
            ],
        });
        expect(details.version).toBe(1);
        expect(details.liabilities[0]).toMatchObject({
            balance: 200000,
            interestRate: 5.75,
            repaymentAmount: 1600,
            repaymentFrequency: "month",
            rateType: "VARIABLE",
        });
        expect(details.accounts[0]).toMatchObject({ includedInTotals: false });
        expect(details.holdings[0].currentValue).toBe(0.02);
        expect(JSON.stringify(details)).not.toContain("PRIVATE");
        expect(JSON.stringify(details)).not.toContain("Private street");
        expect(details).not.toHaveProperty("budgets");
        asset.currentValue = 700000;
        expect(details.assets[0].currentValue).toBe(600000);
        expect(snapshotDetailsSchema.parse(details)).toEqual(details);
    });

    it("keeps missing balances and excluded currencies explicit", () => {
        const details = snapshotDetails({
            assets: [],
            liabilities: [],
            accounts: [
                {
                    id: "bank",
                    name: "Foreign cash",
                    type: "cash",
                    currency: "USD",
                    balance: null,
                    number: null,
                    institution: null,
                    freshness: null,
                    observedAt: null,
                },
            ],
            holdings: [],
            superAccounts: [],
        });
        expect(details.accounts[0]).toMatchObject({
            currency: "USD",
            balance: null,
            includedInTotals: false,
        });
        expect(
            snapshotDetailsSchema.safeParse({ ...details, version: 2 }).success,
        ).toBe(false);
    });
});
