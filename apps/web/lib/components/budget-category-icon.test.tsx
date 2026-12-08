import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { BudgetCategoryIcon } from "../../app/components/wealth/budget/items/category-icon";

it("leaves unconfigured transaction categories text-only, including reassigned linked sources", () => {
    expect(
        renderToStaticMarkup(
            <BudgetCategoryIcon
                category="Insurance"
                entries={
                    [
                        { source: "liability", category: "Insurance" },
                    ] as RoutedEntry[]
                }
            />,
        ),
    ).toBe("");
    expect(
        renderToStaticMarkup(
            <BudgetCategoryIcon category="Loan repayments" entries={[]} />,
        ),
    ).toBe("");
});
