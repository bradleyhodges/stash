vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "../auth/csrf-token";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    suggestions: vi.fn(),
    matchingRead: vi.fn(),
    matchingWrite: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.owner,
    reportWealthFailure: mocks.report,
}));
vi.mock("@/lib/transactions/server", () => ({
    readTransactions: mocks.read,
    updateTransactions: mocks.write,
    readSuggestions: mocks.suggestions,
}));
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingRules: mocks.matchingRead,
}));
vi.mock("@repo/database/budget-matching/write", () => ({
    writeBillMatching: mocks.matchingWrite,
}));
const transactions = await import("../../app/api/transactions/route");
const matching = await import("../../app/api/budget/matching/route");
const raw = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const token = "a".repeat(128);
const post = (path: string, body: unknown) =>
    new NextRequest(`https://stash.test/api/${path}`, {
        method: "POST",
        headers: {
            origin: "https://stash.test",
            "content-type": "application/json",
            cookie: `${CSRF_COOKIE_NAME}=${token}`,
            [PORTAL_CSRF_HEADER]: token,
        },
        body: JSON.stringify(body),
    });

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("STASH_PUBLIC_ORIGIN", "https://stash.test");
    mocks.owner.mockResolvedValue("session-owner");
    mocks.write.mockResolvedValue({ success: true });
    mocks.read.mockResolvedValue({
        transactions: [],
        accounts: [{ id: raw, name: "Everyday" }],
        rules: [],
        categories: [],
        page: 1,
        limit: 50,
        total: 0,
    });
});
afterEach(() => vi.unstubAllEnvs());

describe("transaction and matching identifier HTTP boundaries", () => {
    it("loads saved payment details under the session owner and returns public identities", async () => {
        mocks.matchingWrite.mockResolvedValue({
            transactions: [
                {
                    id: raw,
                    connectionId: raw,
                    accountId: raw,
                    merchantId: null,
                    merchant: "Historical payment",
                    amount: -80,
                    currency: "AUD",
                    date: "2024-01-01",
                },
            ],
        });
        const response = await matching.POST(
            post("budget/matching", {
                action: "payments.read",
                transactionIds: [
                    {
                        connectionId: `connection_${raw}`,
                        accountId: `account_${raw}`,
                        transactionId: `txn_${raw}`,
                    },
                ],
            }),
        );
        expect(response.status).toBe(200);
        expect(mocks.matchingWrite).toHaveBeenCalledWith("session-owner", {
            action: "payments.read",
            transactionIds: [
                { connectionId: raw, accountId: raw, transactionId: raw },
            ],
        });
        expect(await response.json()).toMatchObject({
            transactions: [
                {
                    id: `txn_${raw}`,
                    connectionId: `connection_${raw}`,
                    accountId: `account_${raw}`,
                    merchant: "Historical payment",
                    amount: -80,
                },
            ],
        });
        expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
    it.each([
        { transactionIds: [] },
        {
            transactionIds: Array.from({ length: 51 }, (_, index) => ({
                connectionId: `connection_${raw}`,
                accountId: `account_${raw}`,
                transactionId: `txn_${raw.slice(0, -2)}${index.toString().padStart(2, "0")}`,
            })),
        },
        {
            transactionIds: [
                {
                    connectionId: `connection_${raw}`,
                    accountId: `account_${raw}`,
                    transactionId: raw,
                },
            ],
        },
    ])(
        "rejects invalid saved payment lookups before database access",
        async ({ transactionIds }) => {
            const response = await matching.POST(
                post("budget/matching", {
                    action: "payments.read",
                    transactionIds,
                }),
            );
            expect(response.status).toBe(400);
            expect(mocks.matchingWrite).not.toHaveBeenCalled();
        },
    );
    it("decodes query IDs under the session owner and encodes returned account choices", async () => {
        const request = new NextRequest(
            `https://stash.test/api/transactions?accounts=account_${raw}&user=foreign`,
        );
        const response = await transactions.GET(request);
        expect(response.status).toBe(200);
        expect(mocks.read).toHaveBeenCalledWith(
            "session-owner",
            expect.objectContaining({ accounts: [raw] }),
            request.signal,
        );
        expect(await response.json()).toMatchObject({
            accounts: [
                { id: `account_${raw}`, href: `/accounts/account_${raw}` },
            ],
        });
        expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
    it.each([raw, `connection_${raw}`, "account_invalid"])(
        "rejects non-account query IDs %s before lookup",
        async (value) => {
            const response = await transactions.GET(
                new NextRequest(
                    `https://stash.test/api/transactions?account=${value}`,
                ),
            );
            expect(response.status).toBe(400);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );
    it("decodes the complete transaction identity for an owned mutation", async () => {
        const response = await transactions.POST(
            post("transactions", {
                action: "annotate",
                connectionId: `connection_${raw}`,
                accountId: `account_${raw}`,
                transactionId: `txn_${raw}`,
                category: "Food",
                note: "Reviewed",
                isTransfer: false,
            }),
        );
        expect(response.status).toBe(200);
        expect(mocks.write).toHaveBeenCalledWith("session-owner", {
            action: "annotate",
            connectionId: raw,
            accountId: raw,
            transactionId: raw,
            category: "Food",
            note: "Reviewed",
            isTransfer: false,
        });
    });
    it.each([
        null,
        0,
        [],
        {},
        { action: "rule.save" },
        { action: "rule.delete", id: raw },
        { action: "rule.delete", id: `matching_rule_${raw}` },
    ])(
        "rejects malformed transaction commands %j without write access",
        async (body) => {
            expect(
                (await transactions.POST(post("transactions", body))).status,
            ).toBe(400);
            expect(mocks.write).not.toHaveBeenCalled();
        },
    );
    it("decodes matching identities and encodes suggested merchant IDs", async () => {
        mocks.matchingWrite.mockResolvedValue({
            currency: "AUD",
            merchantId: raw,
            merchantName: null,
            amount: 5,
            amountTolerance: 0,
            intervalDays: null,
            intervalToleranceDays: 0,
            descriptionKeywords: [],
        });
        const response = await matching.POST(
            post("budget/matching", {
                action: "suggest",
                transactionIds: [
                    {
                        connectionId: `connection_${raw}`,
                        accountId: `account_${raw}`,
                        transactionId: `txn_${raw}`,
                    },
                ],
            }),
        );
        expect(response.status).toBe(200);
        expect(mocks.matchingWrite).toHaveBeenCalledWith("session-owner", {
            action: "suggest",
            transactionIds: [
                { connectionId: raw, accountId: raw, transactionId: raw },
            ],
        });
        expect(await response.json()).toMatchObject({
            merchantId: `merchant_${raw}`,
        });
    });
    it.each([
        null,
        0,
        [],
        {},
        { action: "rule.save" },
        {
            action: "suggest",
            transactionIds: [
                {
                    connectionId: `connection_${raw}`,
                    accountId: `account_${raw}`,
                    transactionId: raw,
                },
            ],
        },
    ])(
        "rejects malformed matching commands %j before database access",
        async (body) => {
            expect(
                (await matching.POST(post("budget/matching", body))).status,
            ).toBe(400);
            expect(mocks.matchingWrite).not.toHaveBeenCalled();
        },
    );
});
