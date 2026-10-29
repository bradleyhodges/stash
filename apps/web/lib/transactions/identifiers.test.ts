import { fromPublicId, toPublicId } from "@repo/database/records/identifiers";
import {
    privateTransactionCommand,
    privateTransactionFilters,
    publicCashFlow,
    publicSuggestionState,
    publicTransaction,
    publicTransactionCommand,
    publicTransactionState,
} from "@repo/database/records/wire/transactions";
import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type {
    Transaction,
    TransactionCommand,
} from "@repo/database/transactions/types";
import { describe, expect, it } from "vitest";

import { serializeTransactions } from "./export";
import {
    cashFlowFilters,
    transactionCommand,
    transactionFilters,
} from "./schemas";

const raw = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const id = (kind: Parameters<typeof toPublicId>[0]) => toPublicId(kind, raw);
const row: Transaction = {
    id: raw,
    connectionId: raw,
    accountId: raw,
    merchantId: raw,
    accountName: "Everyday",
    date: "2026-10-10",
    merchant: "Store",
    description: "Payment",
    amount: -5,
    currency: "AUD",
    status: "posted",
    category: "Food",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
    links: { account: { type: "account", id: raw, href: `/accounts/${raw}` } },
    presentation: {
        kind: "bill",
        label: "Payment for power",
        logo: null,
        link: {
            prefix: "Payment for",
            name: "Power",
            type: "budget",
            id: raw,
            href: `/budget/${raw}`,
        },
    },
};

describe("transaction public identifiers", () => {
    it("prefixes transfer counterpart identities and preserves grouped entry counts", () => {
        const result = publicTransactionState({
            transactions: [
                {
                    ...row,
                    transfer: { direction: "outgoing", counterpartId: raw },
                },
            ],
            accounts: [],
            categories: [],
            rules: [],
            page: 1,
            limit: 10,
            total: 2,
            totalEntries: 1,
        });
        expect(result.transactions[0].transfer).toEqual({
            direction: "outgoing",
            counterpartId: id("txn"),
        });
        expect(result.total).toBe(2);
        expect(result.totalEntries).toBe(1);
    });
    it("encodes every identifier family, nested link and transaction URL", () => {
        const result = publicTransactionState({
            transactions: [row],
            accounts: [{ id: raw, name: "Everyday" }],
            categories: [
                {
                    id: raw,
                    name: "Food",
                    group: "Living",
                    colour: null,
                    icon: null,
                },
            ],
            rules: [
                {
                    id: raw,
                    name: "Food",
                    pattern: "Store",
                    category: "Food",
                    direction: "expense",
                    isTransfer: false,
                    enabled: true,
                },
            ],
            page: 1,
            limit: 50,
            total: 1,
        });
        expect(result.transactions[0]).toMatchObject({
            id: id("txn"),
            connectionId: id("connection"),
            accountId: id("account"),
            merchantId: id("merchant"),
            links: {
                account: {
                    id: id("account"),
                    href: `/accounts/${id("account")}`,
                },
            },
            presentation: {
                link: { id: id("budget"), href: `/budget/${id("budget")}` },
            },
        });
        const url = new URL(
            result.transactions[0].href ?? "",
            "https://stash.test",
        );
        expect(url.pathname).toBe(`/transactions/${id("txn")}`);
        expect(url.searchParams.get("connection")).toBe(id("connection"));
        expect(url.searchParams.get("account")).toBe(id("account"));
        expect(result.accounts[0].id).toBe(id("account"));
        expect(result.categories[0].id).toBe(id("category"));
        expect(result.rules[0].id).toBe(id("rule"));
        expect(publicTransaction(result.transactions[0])).toEqual(
            result.transactions[0],
        );
    });
    it("round-trips commands without changing business validation or rule defaults", () => {
        const commands: TransactionCommand[] = [
            {
                action: "annotate",
                connectionId: raw,
                accountId: raw,
                transactionId: raw,
                category: "Food",
                note: "",
                isTransfer: false,
                budgetItemId: raw,
            },
            {
                action: "rule.save",
                rule: {
                    id: raw,
                    name: "Food",
                    pattern: "Store",
                    category: "Food",
                    direction: "any",
                    enabled: true,
                    isTransfer: false,
                },
            },
            { action: "rule.delete", id: raw },
            { action: "recurring.accept", key: "a".repeat(64) },
            { action: "recurring.dismiss", key: "b".repeat(64) },
        ];
        for (const command of commands) {
            const wire = publicTransactionCommand(command);
            expect(privateTransactionCommand(wire)).toEqual(command);
            const parsed = transactionCommand.parse(wire);
            expect(parsed).toMatchObject(wire);
            if (parsed.action === "rule.save")
                expect(parsed.rule.conditions).toEqual([["Store"]]);
        }
    });
    it.each([raw, `account_${raw}`, `txn_${raw.toLowerCase()}`, "txn_invalid"])(
        "rejects an invalid transaction identifier %s",
        (transactionId) => {
            expect(
                transactionCommand.safeParse({
                    action: "annotate",
                    connectionId: id("connection"),
                    accountId: id("account"),
                    transactionId,
                    category: "Food",
                    note: "",
                    isTransfer: false,
                }).success,
            ).toBe(false);
        },
    );
    it("validates repeated account filters, retaining public schema output", () => {
        const parsed = transactionFilters.parse({
            account: id("account"),
            accounts: [id("account")],
        });
        expect(parsed).toMatchObject({
            page: 1,
            limit: 50,
            account: id("account"),
            accounts: [id("account")],
            from: "",
            to: "",
        });
        expect(privateTransactionFilters(parsed)).toMatchObject({
            account: raw,
            accounts: [raw],
        });
        for (const invalid of [raw, id("connection"), "account_bad"]) {
            expect(
                transactionFilters.safeParse({ account: invalid }).success,
            ).toBe(false);
            expect(
                transactionFilters.safeParse({ accounts: [invalid] }).success,
            ).toBe(false);
            expect(
                cashFlowFilters.safeParse({
                    from: "2026-10-01",
                    to: "2026-10-10",
                    accounts: [invalid],
                }).success,
            ).toBe(false);
        }
    });
    it("encodes download fields for CSV, JSON and text", () => {
        for (const format of ["csv", "json", "txt"] as const) {
            const output = serializeTransactions(
                [publicTransaction(row)],
                format,
            );
            for (const kind of ["txn", "connection", "account"] as const)
                expect(output).toContain(id(kind));
        }
    });
    it("shapes recurring and insight references without treating opaque keys as entity IDs", () => {
        const suggestions = publicSuggestionState({
            suggestions: [
                {
                    key: "a".repeat(64),
                    name: "Power",
                    accountId: raw,
                    accountName: "Everyday",
                    direction: "expense",
                    amount: 5,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-11-10",
                    occurrences: 3,
                    firstDate: "2026-08-10",
                    lastDate: "2026-10-10",
                    confidence: "high",
                    links: row.links,
                },
            ],
            sampleSize: 3,
            limited: false,
        });
        expect(suggestions.suggestions[0]).toMatchObject({
            accountId: id("account"),
            key: "a".repeat(64),
            links: { account: { id: id("account") } },
        });
        const flow: CashFlow = {
            from: "2026-10-01",
            to: "2026-10-10",
            currency: "AUD",
            inflow: 0,
            outflow: 5,
            net: -5,
            count: 1,
            sources: [],
            categories: [
                {
                    name: "Food",
                    amount: 5,
                    count: 1,
                    links: {
                        accounts: [
                            {
                                type: "account",
                                id: raw,
                                href: `/accounts/${raw}`,
                            },
                        ],
                        sources: [
                            { type: "budget", id: raw, href: `/budget/${raw}` },
                        ],
                    },
                },
            ],
            points: [],
            interval: "day",
            coverage: {
                transfers: 0,
                ignored: 0,
                unavailable: 0,
                excludedCurrencies: [],
                excludedCurrencyCount: 0,
                latestObservation: null,
            },
        };
        expect(publicCashFlow(flow).categories[0].links).toMatchObject({
            accounts: [{ id: id("account") }],
            sources: [{ id: id("budget") }],
        });
        expect(fromPublicId("txn", publicTransaction(row).id)).toBe(raw);
    });
});
