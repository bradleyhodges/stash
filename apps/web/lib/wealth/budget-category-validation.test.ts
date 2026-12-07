import { BUDGET_CATEGORIES } from "@repo/database/budget/categories";
import { requireBudgetCategories } from "@repo/database/budget/category-validation";
import type { Transaction } from "@repo/database/transaction";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("budget category validation", () => {
    it("allows built-in choices and Uncategorised before an owner has any sources", async () => {
        const sql = vi.fn().mockResolvedValue([]);
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Uncategorised",
                ...BUDGET_CATEGORIES.map((category) => category.name),
            ]),
        ).resolves.toBeUndefined();
        expect(sql).toHaveBeenCalledOnce();
    });

    it("binds distinct custom choices as one array when checking the owner's catalogue", async () => {
        const choices = ["Food, dining", "Kids", "activities"];
        const sql = vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce(choices.map((name) => ({ name })));

        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Uncategorised",
                ...choices,
                ...choices,
            ]),
        ).resolves.toBeUndefined();
        expect(sql).toHaveBeenNthCalledWith(
            2,
            expect.any(Array),
            "owner",
            choices,
        );
    });

    it("still rejects a category outside the built-in and owner's live catalogue", async () => {
        const sql = vi.fn().mockResolvedValue([]);
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Another owner's category",
            ]),
        ).rejects.toThrow("Choose an available category from the list");
    });
});
