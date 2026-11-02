import { expect, it } from "vitest";

import { categoryValue, transactionRuleDraft } from "./rule-draft";

it("prefills the raw descriptor when no merchant exists and distinguishes incoming, zero and unknown amounts", () => {
    for (const [amount, direction] of [
        [120, "income"],
        [-120, "expense"],
        [0, "any"],
        [null, "any"],
    ] as const) {
        expect(
            transactionRuleDraft({
                merchant: "",
                description: "  BANK DEPOSIT  ",
                amount,
                category: "Salary",
                isTransfer: false,
            }),
        ).toEqual({
            name: "BANK DEPOSIT payments",
            pattern: "BANK DEPOSIT",
            direction,
            category: "Salary",
            isTransfer: false,
            enabled: true,
        });
    }
    expect(
        transactionRuleDraft({
            merchant: "x".repeat(200),
            description: "raw",
            amount: 1,
            category: "Salary",
            isTransfer: false,
        }).pattern,
    ).toHaveLength(160);
});
it("canonicalises existing category casing without allowing custom values", () => {
    const categories = [
        {
            id: "salary",
            name: "Salary",
            group: "Income",
            colour: null,
            icon: null,
        },
    ];
    expect(categoryValue(categories, " salary ")).toBe("Salary");
    expect(categoryValue(categories, "Custom")).toBe("");
});

it("preserves exact provider labels before resolving legacy casing", () => {
    const categories = ["Salary", " Salary "].map((name) => ({
        id: name,
        name,
        group: "Income",
        colour: null,
        icon: null,
    }));
    expect(categoryValue(categories, " Salary ")).toBe(" Salary ");
    expect(categoryValue(categories.slice(1), " salary ")).toBe(" Salary ");
});
