import { BUDGET_CATEGORIES } from "@repo/database/budget/categories";
import { requireBudgetCategories } from "@repo/database/budget/category-validation";
import type { Transaction } from "@repo/database/transaction";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("budget category validation", () => {
    it("allows built-in choices and Uncategorised before an owner has any sources", async () => {
        const sql = Object.assign(vi.fn().mockResolvedValue([]), {
            array: vi.fn((values: string[]) => values),
        });
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Uncategorised",
                ...BUDGET_CATEGORIES.map((category) => category.name),
            ]),
        ).resolves.toBeUndefined();
        expect(sql).toHaveBeenCalledOnce();
    });

    it("still rejects a category outside the built-in and owner's live catalogue", async () => {
        const sql = Object.assign(vi.fn().mockResolvedValue([]), {
            array: vi.fn((values: string[]) => values),
        });
        await expect(
            requireBudgetCategories(sql as unknown as Transaction, "owner", [
                "Another owner's category",
            ]),
        ).rejects.toThrow("Choose an available category from the list");
    });
});
