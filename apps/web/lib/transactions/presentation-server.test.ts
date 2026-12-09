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

import type { DatabaseClient } from "@repo/database/drizzle/client";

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
                id: "01ARZ3NDEKTSV4RRFFQ69G5FAA",
                employerName: "Example Employer",
                employerId: "01ARZ3NDEKTSV4RRFFQ69G5FAC",
            },
        ],
        rentalDtos: [
            {
                id: "rental",
                name: "Rent stream",
                propertyName: "My property",
                propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FAB",
            },
        ],
    });
});
it("links matched bill charges to their source and preserves the bank description", async () => {
    const charge = { ...row("bill"), amount: -100 };
    const rule = { id: "rule", sourceKey: "budget:01ARZ3NDEKTSV4RRFFQ69G5FAD" };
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
        {} as DatabaseClient,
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
            href: "/budget/budget_01ARZ3NDEKTSV4RRFFQ69G5FAD",
            id: "budget_01ARZ3NDEKTSV4RRFFQ69G5FAD",
            type: "budget",
        },
    });
    expect(result.description).toBe(charge.description);
});

it("links a one-off budget attribution even when no matching rule exists", async () => {
    const charge = { ...row("manual"), amount: -100 };
    mocks.bills.mockResolvedValue({
        links: new Map(),
        sources: [],
        statuses: new Map(),
        assignments: new Map([
            [
                JSON.stringify([
                    charge.connectionId,
                    charge.accountId,
                    charge.id,
                ]),
                {
                    budgetId: "01ARZ3NDEKTSV4RRFFQ69G5FAD",
                    name: "Going out",
                    transaction: charge,
                },
            ],
        ]),
    });
    const [result] = await presentTransactions(
        {} as DatabaseClient,
        "owner",
        [charge],
        [],
    );
    expect(result.presentation).toMatchObject({
        kind: "bill",
        label: "Payment for Going out",
        link: {
            name: "Going out",
            href: "/budget/budget_01ARZ3NDEKTSV4RRFFQ69G5FAD",
        },
    });
    expect(result.description).toBe(charge.description);
});

it.each([-100, 100])(
    "links settled transfer payments of %s to the matched debt",
    async (amount) => {
        const payment = {
            ...row("mortgage"),
            amount,
            isTransfer: true,
        };
        const sourceKey = "liability:01ARZ3NDEKTSV4RRFFQ69G5FAD";
        const rule = { id: "rule", sourceKey };
        mocks.bills.mockResolvedValue({
            links: new Map([
                [JSON.stringify(["connection", "account", "mortgage"]), rule],
            ]),
            sources: [{ rule, name: "Home loan" }],
            statuses: new Map(),
        });
        const [result] = await presentTransactions(
            {} as DatabaseClient,
            "owner",
            [payment],
            [],
        );

        expect(result.presentation).toMatchObject({
            kind: "bill",
            label: "Payment for Home loan",
            link: {
                type: "liability",
                href: "/liabilities/liability_01ARZ3NDEKTSV4RRFFQ69G5FAD",
            },
        });
        expect(result.isTransfer).toBe(true);
        expect(mocks.classify).not.toHaveBeenCalled();
    },
);

it("uses existing income matches, property names and raw descriptions", async () => {
    mocks.classify.mockResolvedValue([
        receipt("salary", {
            type: "employment",
            id: "01ARZ3NDEKTSV4RRFFQ69G5FAA",
        }),
        receipt("rent", { type: "rental", id: "rental" }),
        receipt("ambiguous", null),
    ]);
    const rows = await presentTransactions(
        {} as DatabaseClient,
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
    expect(rows[0].presentation?.logo).toBe(
        "/api/employers/employer_01ARZ3NDEKTSV4RRFFQ69G5FAC/logo",
    );
    expect(rows[0].presentation?.link).toEqual({
        prefix: "Salary from",
        name: "Example Employer",
        href: "/income/employment/employment_01ARZ3NDEKTSV4RRFFQ69G5FAA",
        id: "employment_01ARZ3NDEKTSV4RRFFQ69G5FAA",
        type: "employment",
    });
    expect(rows[1].presentation?.link).toEqual({
        prefix: "Rental income for",
        name: "My property",
        href: "/property/property_01ARZ3NDEKTSV4RRFFQ69G5FAB",
        id: "property_01ARZ3NDEKTSV4RRFFQ69G5FAB",
        type: "property",
    });
    expect(rows[2].presentation?.link).toBeUndefined();
    expect(mocks.context).toHaveBeenCalledWith({}, "owner");
    expect(mocks.classify.mock.calls[0][2][0].source.accountId).toBe("account");
});
