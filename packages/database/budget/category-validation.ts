import "server-only";

import { DomainError } from "../query";
import type { Transaction } from "../transaction";

/** Validates against the same names as transaction rules, plus the unassigned budget state. */
export const availableBudgetCategories = async (
    sql: Transaction,
    user: string,
    categories: string[],
): Promise<Set<string>> => {
    const allowed = new Set(["Uncategorised"]);
    const choices = [...new Set(categories)].filter(
        (name) => !allowed.has(name),
    );
    if (!choices.length) return allowed;

    // Bind labels as a text array so commas and other punctuation stay literal
    const rows = await sql<{ name: string }[]>`
        select name from stash.stash_transaction_category_names(${user}) as category(name)
        where name = any(${choices}::text[])`;
    for (const { name } of rows) allowed.add(name);

    return allowed;
};

/** Rejects stale assignments while the editor can safely omit obsolete ordering labels. */
export const requireBudgetCategories = async (
    sql: Transaction,
    user: string,
    categories: string[],
): Promise<void> => {
    const available = await availableBudgetCategories(sql, user, categories);
    if (categories.some((name) => !available.has(name)))
        throw new DomainError("Choose an available category from the list");
};
