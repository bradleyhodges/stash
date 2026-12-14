import { requireBudgetCategories } from "@repo/database/budget/category-validation";
import type { Transaction } from "@repo/database/transaction";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("budget category validation", () => {
    it("allows unassigned budgets even with no categories", async () => {
        const sql = vi.fn();
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Uncategorised",
            ]),
        ).resolves.toBeUndefined();
        expect(sql).not.toHaveBeenCalled();
    });

    it("binds distinct custom choices as one array when checking the owner's catalogue", async () => {
        const choices = ["Business", "Food, dining", "Kids", "activities"];
        const sql = vi
            .fn()
            .mockResolvedValueOnce(choices.map((name) => ({ name })));

        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Uncategorised",
                ...choices,
                ...choices,
            ]),
        ).resolves.toBeUndefined();
        expect(sql).toHaveBeenNthCalledWith(
            1,
            expect.any(Array),
            "owner",
            choices,
        );
    });

    it("still rejects a category outside the owner's catalogue", async () => {
        const sql = vi.fn().mockResolvedValue([]);
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Another owner's category",
            ]),
        ).rejects.toThrow("Choose an available category from the list");
    });
});
