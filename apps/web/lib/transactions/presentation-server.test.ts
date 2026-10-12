import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    context: vi.fn(),
    classify: vi.fn(),
    bills: vi.fn(),
}));
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingProjection: mocks.bills,
}));
vi.mock("@repo/database/income/read", () => ({ incomeContext: mocks.context }));
vi.mock("@repo/database/income/receipts", () => ({
    classifyIncomeCandidates: mocks.classify,
}));

import type { SupabaseClient } from "@repo/database/server";
import { presentTransactions } from "./presentation-server";
import type { Transaction } from "./types";

const row = (id: string): Transaction => ({
    id,
    connectionId: "connection",
    accountId: "account",
    accountName: "Everyday",
    date: "2026-10-07",
    description: "  RAW BANK DESCRIPTION  ",
    amount: 100,
    currency: "AUD",
    merchant: "Wrong Merchant",
    merchantId: "merchant",
    status: "posted",
    category: "Income",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
});
const receipt = (id: string, target: unknown) => ({
    source: {
        provider: "bank",
        connectionId: "connection",
        accountId: "account",
        transactionId: id,
    },
    target,
});
beforeEach(() => {
    vi.clearAllMocks();
    mocks.bills.mockResolvedValue({
        links: new Map(),
        sources: [],
        statuses: new Map(),
    });
    mocks.context.mockResolvedValue({
        employmentDtos: [
            {
                id: "job",
                employerName: "Example Employer",
                employerId: "employer",
            },
        ],
        rentalDtos: [
            {
                id: "rental",
                name: "Rent stream",
                propertyName: "My property",
                propertyId: "property",
            },
        ],
    });
});
it("links matched bill charges to their source and preserves the bank description", async () => {
    const charge = { ...row("bill"), amount: -100 };
    const rule = { id: "rule", sourceKey: "budget:internet" };
    mocks.bills.mockResolvedValue({
        links: new Map([
            [
                JSON.stringify([
                    charge.connectionId,
                    charge.accountId,
                    charge.id,
                ]),
                rule,
            ],
        ]),
        sources: [{ rule, name: "Internet" }],
        statuses: new Map(),
    });
    const [result] = await presentTransactions(
        {} as SupabaseClient,
        "owner",
        [charge],
        [],
    );
    expect(result.presentation).toEqual({
        label: "Payment for Internet",
        kind: "bill",
        logo: null,
        link: {
            prefix: "Payment for",
            name: "Internet",
            href: "/budget/internet",
            id: "internet",
            type: "budget",
        },
    });
    expect(result.description).toBe(charge.description);
});
it("uses existing income matches, property names and raw descriptions", async () => {
    mocks.classify.mockResolvedValue([
        receipt("salary", { type: "employment", id: "job" }),
        receipt("rent", { type: "rental", id: "rental" }),
        receipt("ambiguous", null),
    ]);
    const rows = await presentTransactions(
        {} as SupabaseClient,
        "owner",
        [row("salary"), row("rent"), row("ambiguous")],
        [],
    );
    expect(rows.map((r) => r.presentation?.label)).toEqual([
        "Salary from Example Employer",
        "Rental income for My property",
        undefined,
    ]);
    expect(
        rows.every((r) => r.description === "  RAW BANK DESCRIPTION  "),
    ).toBe(true);
    expect(rows[0].presentation?.logo).toBe("/api/employers/employer/logo");
    expect(rows[0].presentation?.link).toEqual({
        prefix: "Salary from",
        name: "Example Employer",
        href: "/income/employment/job",
        id: "job",
        type: "employment",
    });
    expect(rows[1].presentation?.link).toEqual({
        prefix: "Rental income for",
        name: "My property",
        href: "/property/property",
        id: "property",
        type: "property",
    });
    expect(rows[2].presentation?.link).toBeUndefined();
    expect(mocks.context).toHaveBeenCalledWith({}, "owner");
    expect(mocks.classify.mock.calls[0][2][0].source.accountId).toBe("account");
});
it("never turns a debit or pending transaction into a salary receipt", async () => {
    await presentTransactions(
        {} as SupabaseClient,
        "owner",
        [
            { ...row("debit"), amount: -100 },
            { ...row("pending"), status: "pending" },
        ],
        [],
    );
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.classify).not.toHaveBeenCalled();
});
