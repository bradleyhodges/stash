import { describe, expect, it } from "vitest";

import {
    safeLogo,
    type TransferAccount,
    type TransferRecord,
    transferCounterpart,
    transferPresentation,
} from "./presentation";

const accounts: TransferAccount[] = [
    {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAA",
        connectionId: "owner",
        name: "Savings",
        number: "467707421",
        logo: "https://bank.example/logo.png",
    },
    {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAB",
        connectionId: "owner",
        name: "Home loan",
        number: "689048089",
        logo: "https://other.example/logo.png",
    },
];
const debit: TransferRecord = {
    id: "debit",
    connectionId: "owner",
    accountId: "01ARZ3NDEKTSV4RRFFQ69G5FAA",
    date: "2026-10-07",
    amount: -860.72,
    currency: "AUD",
    description:
        "ANZ M-BANKING FUNDS TFER TRANSFER 179257 TO 016318689048089   ",
    reference: "2612J1792579",
};
const credit: TransferRecord = {
    ...debit,
    id: "credit",
    accountId: "01ARZ3NDEKTSV4RRFFQ69G5FAB",
    amount: 860.72,
    description: "ANZ M-BANKING TRANSFER 179257 FROM 467707421   ",
    reference: "2612J1792579280B00GD",
};

describe("linked transaction presentation", () => {
    it("pairs distinct bank references and keeps the source-bank logo in both directions", () => {
        const records = [credit, debit];
        expect(transferCounterpart(credit, records, accounts)).toEqual(
            accounts[0],
        );
        expect(transferCounterpart(debit, records, accounts)).toEqual(
            accounts[1],
        );
        const incoming = transferPresentation(
            { ...credit, accountName: "Home loan" },
            accounts[0],
            accounts[1],
        );
        const outgoing = transferPresentation(
            { ...debit, accountName: "Savings" },
            accounts[1],
            accounts[0],
        );
        expect(incoming).toEqual({
            label: "Transfer from Savings",
            link: {
                prefix: "Transfer from",
                name: "Savings",
                href: "/accounts/account_01ARZ3NDEKTSV4RRFFQ69G5FAA",
                id: "account_01ARZ3NDEKTSV4RRFFQ69G5FAA",
                type: "account",
                logo: accounts[0].logo,
            },
            logo: accounts[0].logo,
            kind: "transfer",
        });
        expect(outgoing).toEqual({
            label: "Transfer to Home loan",
            link: {
                prefix: "Transfer to",
                name: "Home loan",
                href: "/accounts/account_01ARZ3NDEKTSV4RRFFQ69G5FAB",
                id: "account_01ARZ3NDEKTSV4RRFFQ69G5FAB",
                type: "account",
                logo: accounts[1].logo,
            },
            logo: accounts[0].logo,
            kind: "transfer",
        });
        expect(credit.description.endsWith("   ")).toBe(true);
    });
    it("uses a unique explicit account number when the other transaction is outside the page", () => {
        expect(transferCounterpart(credit, [credit], accounts)).toEqual(
            accounts[0],
        );
        expect(
            transferCounterpart(
                credit,
                [credit],
                [...accounts, { ...accounts[0], id: "duplicate" }],
            ),
        ).toBeNull();
    });
    it("rejects coincidental amounts, duplicate references, other currencies and unowned accounts", () => {
        const anonymous = {
            ...credit,
            description: "Transfer received",
            reference: "2612J1792579280B00GD",
        };
        expect(
            transferCounterpart(
                anonymous,
                [anonymous, debit, { ...debit, id: "duplicate" }],
                accounts,
            ),
        ).toBeNull();
        expect(
            transferCounterpart(
                { ...anonymous, reference: null },
                [anonymous, debit],
                accounts,
            ),
        ).toBeNull();
        expect(
            transferCounterpart(
                anonymous,
                [anonymous, { ...debit, currency: "USD" }],
                accounts,
            ),
        ).toBeNull();
        expect(
            transferCounterpart(
                anonymous,
                [anonymous, { ...debit, connectionId: "another-user" }],
                accounts,
            ),
        ).toBeNull();
        expect(
            transferCounterpart(
                anonymous,
                [anonymous, { ...debit, date: "2026-09-01" }],
                accounts,
            ),
        ).toBeNull();
    });
    it("does not mislabel the receiving bank as the originating bank", () => {
        expect(
            transferPresentation(
                { ...credit, accountName: "Home loan" },
                null,
                accounts[1],
            ),
        ).toMatchObject({ label: "Transfer received", logo: null });
    });
    it("rejects unsafe image sources", () => {
        for (const value of [
            "javascript:alert(1)",
            "//example.com/logo",
            "https://user:secret@example.com/logo",
            "http://example.com/logo",
        ])
            expect(safeLogo(value)).toBeNull();
        expect(safeLogo(accounts[0].logo)).toBe(accounts[0].logo);
    });
    it("links an unmatched debit to its own account but keeps unknown credits unlinked", () => {
        const account = { ...accounts[0], id: "01ARZ3NDEKTSV4RRFFQ69G5FAC" };
        expect(
            transferPresentation(
                { amount: -10, accountName: "Savings" },
                null,
                account,
            ).link,
        ).toEqual({
            prefix: "Transfer from",
            name: "Savings",
            href: "/accounts/account_01ARZ3NDEKTSV4RRFFQ69G5FAC",
            id: "account_01ARZ3NDEKTSV4RRFFQ69G5FAC",
            type: "account",
            logo: account.logo,
        });
        expect(
            transferPresentation(
                { amount: 10, accountName: "Savings" },
                null,
                account,
            ).link,
        ).toBeUndefined();
    });
});
