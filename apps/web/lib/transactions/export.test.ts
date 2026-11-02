import { describe, expect, it } from "vitest";

import { serializeTransactions } from "./export";
import type { Transaction } from "./types";

const row: Transaction = {
    id: "id",
    connectionId: "connection",
    accountId: "account",
    accountName: "Everyday",
    date: "2026-10-10",
    description: 'Cafe, "coffee"\nPerth ☕',
    merchant: '=HYPERLINK("https://example.com")',
    merchantId: null,
    amount: -8.99,
    currency: "AUD",
    category: "Eating Out",
    categoryColour: null,
    categoryIcon: null,
    status: "posted",
    note: "a\tb\nc\\d",
    isTransfer: false,
    categorisedBy: "you",
};
describe("transaction export serialization", () => {
    it("quotes CSV, preserves Unicode and protects spreadsheet formulas without changing numeric amounts", () => {
        const csv = serializeTransactions([row], "csv");
        expect(csv).toContain('"Cafe, ""coffee""\nPerth ☕"');
        expect(csv).toContain("'=HYPERLINK");
        expect(csv).toContain(",-8.99,AUD,Eating Out,");
        expect(csv.startsWith("\uFEFFtransaction_id,")).toBe(true);
        expect(csv.endsWith("\r\n")).toBe(true);
    });
    it("writes one physical TSV line per record, escaping embedded tabs, newlines and backslashes", () => {
        const text = serializeTransactions(
            [row, { ...row, amount: null }],
            "txt",
        );
        expect(text.trimEnd().split("\r\n")).toHaveLength(3);
        expect(text).toContain("a\\tb\\nc\\\\d");
        expect(text.split("\r\n")[1].split("\t")).toHaveLength(14);
    });
    it("keeps native JSON numbers, nulls, booleans and text without spreadsheet prefixes", () => {
        const json = JSON.parse(
            serializeTransactions([row, { ...row, amount: null }], "json"),
        );
        expect(json[0]).toMatchObject({
            amount: -8.99,
            merchant: row.merchant,
            description: row.description,
            is_transfer: false,
            category: "Eating Out",
            categorised_by: "you",
        });
        expect(json[1].amount).toBeNull();
        expect(serializeTransactions([], "json")).toBe("[]");
        expect(
            serializeTransactions([], "txt").trimEnd().split("\n"),
        ).toHaveLength(1);
    });
});
