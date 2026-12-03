import { describe, expect, it } from "vitest";

import {
    employmentInputSchema,
    incomeCommandSchema,
    incomeReceiptQuerySchema,
    incomeStateSchema,
    ruleInputSchema,
} from "./schemas";

const employment = {
    employer: { legalName: "Example", abn: null, domain: null },
    type: "full",
    status: "employed",
    startDate: "2026-01-01",
    resignDate: null,
    endDate: null,
    annualSalary: 120000.25,
    netPay: 3200.1,
    currency: "AUD",
    payFrequency: "2w",
    payDayOfWeek: 0,
    payDayOfMonth: null,
    secondPayDayOfMonth: null,
    annualBonusAmount: null,
    annualBonusPercent: null,
    bonusFrequency: null,
    superPercent: 12,
    claimTaxFreeThreshold: true,
    linkedAccountId: null,
};
const rule = {
    name: "Customer",
    provider: "stripe",
    field: "customerId",
    metadataKey: null,
    match: "exact",
    pattern: "cus_ABC",
    connectionId: null,
    accountId: null,
    target: { type: "employment", id: "employment_01ARZ3NDEKTSV4RRFFQ69G5FAV" },
    enabled: true,
};
describe("income trust boundary schemas", () => {
    it("preserves original employment enums and precise cents", () => {
        expect(employmentInputSchema.parse(employment).netPay).toBe(3200.1);
    });
    it.each([0.001, -1, Infinity, 1_000_000_000_001])(
        "rejects invalid amount %s",
        (netPay) => {
            expect(
                employmentInputSchema.safeParse({ ...employment, netPay })
                    .success,
            ).toBe(false);
        },
    );
    it("rejects end dates before start and invalid twice monthly days", () => {
        expect(
            employmentInputSchema.safeParse({
                ...employment,
                endDate: "2025-12-31",
            }).success,
        ).toBe(false);
        expect(
            employmentInputSchema.safeParse({
                ...employment,
                payFrequency: "x2m",
                payDayOfMonth: 15,
                secondPayDayOfMonth: 15,
            }).success,
        ).toBe(false);
        expect(
            employmentInputSchema.safeParse({
                ...employment,
                payFrequency: "x2m",
                payDayOfMonth: 15,
                secondPayDayOfMonth: null,
            }).success,
        ).toBe(false);
        expect(
            employmentInputSchema.safeParse({
                ...employment,
                payFrequency: "x2m",
                payDayOfMonth: 15,
                secondPayDayOfMonth: 30,
            }).success,
        ).toBe(true);
    });
    it("requires exact customer identifiers and explicit metadata keys", () => {
        expect(ruleInputSchema.parse(rule).pattern).toBe("cus_ABC");
        expect(
            ruleInputSchema.safeParse({ ...rule, match: "contains" }).success,
        ).toBe(false);
        expect(
            ruleInputSchema.safeParse({ ...rule, field: "metadata" }).success,
        ).toBe(false);
        expect(
            ruleInputSchema.safeParse({
                ...rule,
                field: "metadata",
                metadataKey: "InvoiceID",
                match: "contains",
            }).success,
        ).toBe(true);
    });
    it("does not allow bank customer rules, ignore automatic rules, or owner injection", () => {
        expect(
            ruleInputSchema.safeParse({ ...rule, provider: "bank" }).success,
        ).toBe(false);
        expect(
            ruleInputSchema.safeParse({ ...rule, target: { type: "ignore" } })
                .success,
        ).toBe(false);
        expect(
            incomeCommandSchema.safeParse({
                requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
                action: "preference.weekStart",
                startOfWeek: 0,
                user: "victim",
            }).success,
        ).toBe(false);
    });
    it("requires explicit valid source identities and replay IDs", () => {
        expect(
            incomeCommandSchema.safeParse({
                requestId: "bad",
                action: "receipt.assign",
                source: {
                    provider: "stripe",
                    connectionId: "bad",
                    transactionId: "txn_1",
                },
                target: { type: "ignore" },
            }).success,
        ).toBe(false);
    });
    it("defaults to bank only, isolates Stripe test mode, and bounds date range", () => {
        const query = {
            view: "receipts",
            from: "2026-01-01",
            to: "2026-10-09",
        };
        expect(incomeReceiptQuerySchema.parse(query)).toMatchObject({
            provider: "bank",
            mode: "live",
            page: 1,
            limit: 100,
        });
        expect(
            incomeReceiptQuerySchema.safeParse({ ...query, mode: "test" })
                .success,
        ).toBe(false);
        expect(
            incomeReceiptQuerySchema.safeParse({
                ...query,
                provider: "stripe",
                mode: "test",
            }).success,
        ).toBe(true);
        expect(
            incomeReceiptQuerySchema.safeParse({ ...query, to: "2028-01-01" })
                .success,
        ).toBe(false);
        expect(
            incomeReceiptQuerySchema.safeParse({ ...query, limit: 201 })
                .success,
        ).toBe(false);
    });
    it("retains nested selected employer and strips secret or lease fields from DTOs", () => {
        const employer = {
            id: "employer_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            legalName: "Example",
            abn: "12345678901",
            domain: "example.test",
            shared: true,
        };
        const dto = {
            ...employment,
            id: "employment_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            employerId: "employer_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            employerName: "Example",
            employer,
        };
        const page = { page: 1, limit: 100, total: 0, hasMore: false };
        const keys = [
            "employments",
            "employers",
            "rentals",
            "rules",
            "accounts",
            "properties",
            "stripeConnections",
        ];
        const state = {
            employments: [dto],
            employers: [],
            rentals: [],
            rules: [],
            accounts: [
                {
                    id: "account_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                    connectionId: "connection_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                    name: "Savings",
                    currency: "AUD",
                    institutionLogo: "https://bank.example/logo.png",
                },
            ],
            properties: [],
            stripeConnections: [],
            preferences: {
                startOfWeek: 0,
                stripeAvailable: true,
                stripeEnabled: true,
                stripeHasKey: true,
                stripe_api_key: "sensitive",
            },
            references: {
                employments: [dto],
                employers: [employer],
                rentals: [],
                accounts: [
                    {
                        id: "account_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                        connectionId: "connection_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                        name: "Savings",
                        currency: "AUD",
                        institutionLogo: "https://bank.example/logo.png",
                    },
                ],
                properties: [],
                stripeConnections: [],
            },
            pagination: Object.fromEntries(keys.map((key) => [key, page])),
            encrypted_key: "sensitive",
        };
        const parsed = incomeStateSchema.parse(state);
        expect(parsed.employments[0].employer?.abn).toBe("12345678901");
        expect(JSON.stringify(parsed)).not.toContain("sensitive");
        expect(parsed.references.employments).toHaveLength(1);
        expect(parsed.accounts[0].institutionLogo).toBe(
            "https://bank.example/logo.png",
        );
        expect(parsed.references.accounts[0].institutionLogo).toBe(
            "https://bank.example/logo.png",
        );
    });
});
