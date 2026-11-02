import { describe, expect, it } from "vitest";

import { budgetCategoryNames } from "./budget-categories";

const categories = ["Car", "Internet & Phone", "Pets"].map((name) => ({
    id: name,
    name,
    group: "Group",
    colour: null,
    icon: null,
}));

describe("budget category catalogue", () => {
    it("uses live categories and occupied legacy/source groups without reviving stale static choices", () => {
        expect(
            budgetCategoryNames(
                {
                    categories,
                    entries: [
                        { category: "Loan repayments" },
                        { category: "Rental income" },
                        { category: "Existing custom label" },
                        { category: "Car" },
                    ],
                },
                [
                    "Home & utilities",
                    "Subscriptions",
                    "Pets",
                    "Existing custom label",
                ],
            ),
        ).toEqual([
            "Pets",
            "Existing custom label",
            "Car",
            "Internet & Phone",
            "Loan repayments",
            "Rental income",
        ]);
    });
    it("does not invent categories when the catalogue and budget are empty", () => {
        expect(
            budgetCategoryNames({ categories: [], entries: [] }, ["Shopping"]),
        ).toEqual([]);
    });
});
