import "server-only";

import type { PlanSource } from "@repo/shared/budget/types";
import { DomainError } from "../query";
import type { Transaction } from "../transaction";
import { BUDGET_CATEGORIES, defaultBudgetCategory } from "./categories";

/** Preserve occupied/source groups while limiting new choices to the owner's live catalogue. */
export const availableBudgetCategories = async (
    sql: Transaction,
    user: string,
    categories: string[],
): Promise<Set<string>> => {
    const names = [...new Set(categories)];
    if (!names.length) return new Set<string>();

    const sources = await sql<
        { category: string | null; source: PlanSource }[]
    >`
        with sources as (
            select 'budget:'||id as key,'budget' as source from stash.budget where "user"=${user} and deleted_at is null
            union all select 'employment:'||id,'employment' from stash.employment where "user"=${user} and deleted_at is null
            union all select 'liability:'||id,'liability' from stash.liability where "user"=${user} and deleted_at is null
            union all select 'rental:'||r.id,'rental' from stash.rental_income r join stash.property p on p.id=r.property_id and p."user"=${user} and p.deleted_at is null where r."user"=${user} and r.deleted_at is null
        )
        select a.category,s.source from sources s left join stash.budget_assignment a on a."user"=${user} and a.source_key=s.key`;

    // Existing assignments and the default groups of owned sources remain selectable
    const allowed = new Set([
        defaultBudgetCategory("budget"),
        ...BUDGET_CATEGORIES.map((category) => category.name),
        ...sources.flatMap((source) => [
            defaultBudgetCategory(source.source),
            ...(source.category ? [source.category] : []),
        ]),
    ]);
    const choices = names.filter((name) => !allowed.has(name));
    if (!choices.length) return allowed;

    // Bind the remaining names as a text array so punctuation in custom labels stays literal
    const live = await sql<{ name: string }[]>`
        select name from stash.stash_transaction_category_names(${user}) as category(name)
        where name = any(${choices}::text[])`;
    for (const { name } of live) allowed.add(name);

    return allowed;
};

/** Validate assignments; obsolete ordering-only labels can instead be safely omitted. */
export const requireBudgetCategories = async (
    sql: Transaction,
    user: string,
    categories: string[],
): Promise<void> => {
    const available = await availableBudgetCategories(sql, user, categories);
    if (categories.some((name) => !available.has(name)))
        throw new DomainError("Choose an available category from the list");
};
