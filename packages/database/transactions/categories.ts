import "server-only";

import { MAX_TRANSACTION_CATEGORY_ROWS } from "@repo/shared/transactions/category-limits";
import type { TransactionCategory } from "@repo/shared/transactions/types";
import { type DatabaseReader, queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient } from "../server";
import type { Tables } from "../types/supabase";

/** Read selectable categories from the owner's current Redbark connections. */
export async function readTransactionCategories(
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<TransactionCategory[]> {
    return (await readTransactionCategoryCatalogue(user, client, signal))
        .categories;
}

/** Reuse the owned catalogue for both picker choices and transaction appearance. */
export async function readTransactionCategoryCatalogue(
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
) {
    const db = client ?? (await createDatabaseClient());
    const timeout = queryTimeout(signal);
    const rows = await collectRows(
        (from, to) =>
            queryResult<
                Pick<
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
                > & { user_redbark: Pick<Tables<"user_redbark">, "user"> }
            >(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."user_redbark_id", t."name", t."parent_id", t."source_parent_id", t."position", t."color", t."icon", t."tabler_icon", t."archived", t."changed_at", case when "user_redbark".id is null then null else (select row_to_json(j) from (select "user_redbark"."user") j) end as "user_redbark" from stash."redbark_category" t join stash."user_redbark" "user_redbark" on t.user_redbark_id = user_redbark.id where "user_redbark"."user" = ${user} and t."deleted_at" is null order by t."changed_at" desc, t."user_redbark_id" asc, t."id" asc limit ${to - from + 1} offset ${from}) q`,
                timeout,
            ),
        MAX_TRANSACTION_CATEGORY_ROWS,
    );
    const key = (connection: string, id: string) =>
        JSON.stringify([connection, id]);
    const byId = new Map(
        rows.map((row) => [key(row.user_redbark_id, row.id), row]),
    );
    const parents = new Set(
        rows.flatMap((row) => {
            const parent = row.parent_id;

            return parent ? [key(row.user_redbark_id, parent)] : [];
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
    // The query orders newest first, with stable connection/id ties for duplicate names.
    for (const row of rows) {
        if (parents.has(key(row.user_redbark_id, row.id))) continue;
        let ancestor: typeof row | undefined = row;
        let group = row;
        const visited = new Set<string>();
        while (ancestor) {
            if (
                ancestor.archived === true ||
                !ancestor.name?.trim() ||
                ancestor.name.length > 100 ||
                visited.has(ancestor.id)
            ) {
                ancestor = undefined;
                break;
            }
            visited.add(ancestor.id);
            group = ancestor;
            const parent = ancestor.parent_id;
            if (!parent && ancestor.source_parent_id) {
                ancestor = undefined;
                break;
            }
            if (!parent) break;
            ancestor = byId.get(key(row.user_redbark_id, parent));
        }
        if (!ancestor || !row.name || categories.has(row.name)) continue;
        categories.set(row.name, {
            category: {
                id: row.id,
                name: row.name,
                group: group.name!,
                colour: row.color ?? group.color,
                icon: row.icon ?? group.icon,
                tablerIcon: row.tabler_icon,
            },
            groupPosition: group.position ?? Number.MAX_SAFE_INTEGER,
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
}
