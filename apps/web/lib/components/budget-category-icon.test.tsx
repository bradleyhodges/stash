import type { RoutedEntry } from "@repo/database/budget/allocation-types";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { BudgetCategoryIcon } from "../../app/components/wealth/budget/category-icon";

it.each([
    ["liability", "Loan repayments", "credit-card"],
    ["rental", "Rental income", "home"],
    ["employment", "Salary", "tie"],
] as const)(
    "gives a linked %s group its source icon",
    (source, category, icon) => {
        const entries = [{ source, category }] as RoutedEntry[];
        const markup = renderToStaticMarkup(
            <BudgetCategoryIcon category={category} entries={entries} />,
        );
        expect(markup).toContain(`tabler-icon-${icon}`);
        expect(markup).toContain('aria-hidden="true"');
        expect(
            renderToStaticMarkup(
                <BudgetCategoryIcon
                    category={category}
                    entries={entries}
                    configured={{
                        icon: <svg data-configured="true" />,
                        color: null,
                    }}
                />,
            ),
        ).toContain('data-configured="true"');
    },
);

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
