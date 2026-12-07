import "server-only";

import { MAX_TRANSACTION_CATEGORY_ROWS } from "@repo/shared/transactions/category-limits";
import type { TransactionCategory } from "@repo/shared/transactions/types";
import { type DatabaseReader, queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient } from "../server";
import type { Tables } from "../types/supabase";

/** Reads selectable categories from the owner's current Redbark connections. */
export const readTransactionCategories = async (
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<TransactionCategory[]> =>
    (await readTransactionCategoryCatalogue(user, client, signal)).categories;

type CategoryRow = Pick<
    Tables<"redbark_category">,
    | "id"
    | "user_redbark_id"
    | "name"
    | "parent_id"
    | "source_parent_id"
    | "position"
    | "color"
    | "icon"
    | "tabler_icon"
    | "archived"
    | "changed_at"
> & { user_redbark: Pick<Tables<"user_redbark">, "user"> };

type TransactionCategoryCatalogue = {
    rows: CategoryRow[];
    categories: TransactionCategory[];
};

/**
 * Loads the owned catalogue shared by category pickers and transaction appearance.
 *
 * @param user - The owner of the Redbark connections.
 * @param client - An optional database reader for an existing snapshot.
 * @param signal - Optional cancellation for the paginated reads.
 *
 * @returns Owned rows and sortable leaves with a complete active ancestry.
 */
export const readTransactionCategoryCatalogue = async (
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<TransactionCategoryCatalogue> => {
    const db = client ?? (await createDatabaseClient());
    const timeout = queryTimeout(signal);

    // Load every page before resolving ancestry, since parents may be on later pages
    const rows = await collectRows(
        (from, to) =>
            queryResult<CategoryRow>(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."user_redbark_id", t."name", t."parent_id", t."source_parent_id", t."position", t."color", t."icon", t."tabler_icon", t."archived", t."changed_at", case when "user_redbark".id is null then null else (select row_to_json(j) from (select "user_redbark"."user") j) end as "user_redbark" from stash."redbark_category" t join stash."user_redbark" "user_redbark" on t.user_redbark_id = user_redbark.id where "user_redbark"."user" = ${user} and t."deleted_at" is null order by t."changed_at" desc, t."user_redbark_id" asc, t."id" asc limit ${to - from + 1} offset ${from}) q`,
                timeout,
            ),
        MAX_TRANSACTION_CATEGORY_ROWS,
    );

    // Redbark IDs are scoped to each connection when linking parents and children
    const byId = new Map(
        rows.map((row) => [categoryKey(row.user_redbark_id, row.id), row]),
    );
    const parents = new Set(
        rows.flatMap((row) => {
            const parent = row.parent_id;

            return parent ? [categoryKey(row.user_redbark_id, parent)] : [];
        }),
    );

    const categories = new Map<
        string,
        {
            category: TransactionCategory;
            groupPosition: number;
            position: number;
        }
    >();

    // Keep the newest eligible leaf for an exact name, using the query's stable tie order
    for (const row of rows) {
        if (parents.has(categoryKey(row.user_redbark_id, row.id))) continue;

        const root = findCategoryRoot(row, byId);
        if (!root || !row.name || categories.has(row.name)) continue;

        categories.set(row.name, {
            category: {
                id: row.id,
                name: row.name,
                group: root.name,
                colour: row.color ?? root.row.color,
                icon: row.icon ?? root.row.icon,
                tablerIcon: row.tabler_icon,
            },
            groupPosition: root.row.position ?? Number.MAX_SAFE_INTEGER,
            position: row.position ?? Number.MAX_SAFE_INTEGER,
        });
    }

    const selectable = [...categories.values()]
        .sort(
            (a, b) =>
                a.groupPosition - b.groupPosition ||
                a.category.group.localeCompare(b.category.group) ||
                a.position - b.position ||
                a.category.name.localeCompare(b.category.name),
        )
        .map(({ category }) => category);

    return { rows, categories: selectable };
};

const categoryKey = (connection: string, id: string): string =>
    JSON.stringify([connection, id]);

/** Finds the active, named root of a complete, acyclic ancestry chain. */
const findCategoryRoot = (
    row: CategoryRow,
    byId: Map<string, CategoryRow>,
): { row: CategoryRow; name: string } | null => {
    const visited = new Set<string>();
    let ancestor: CategoryRow | undefined = row;

    while (ancestor) {
        const { archived, id, name, parent_id, source_parent_id } = ancestor;
        if (
            archived === true ||
            !name?.trim() ||
            name.length > 100 ||
            visited.has(id)
        )
            return null;

        // Reject roots that still point to an upstream parent without a local link
        if (!parent_id)
            return source_parent_id ? null : { row: ancestor, name };

        visited.add(id);
        ancestor = byId.get(categoryKey(row.user_redbark_id, parent_id));
    }

    return null;
};
