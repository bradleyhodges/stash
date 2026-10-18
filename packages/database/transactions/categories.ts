import "server-only";
import { collectRows, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { MAX_TRANSACTION_CATEGORY_ROWS } from "./category-limits";
import type { TransactionCategory } from "./types";

/** Read selectable categories from the owner's current Redbark connections. */
export async function readTransactionCategories(
    user: string,
    client?: SupabaseClient,
    signal?: AbortSignal,
): Promise<TransactionCategory[]> {
    return (await readTransactionCategoryCatalogue(user, client, signal))
        .categories;
}

/** Reuse the owned catalogue for both picker choices and transaction appearance. */
export async function readTransactionCategoryCatalogue(
    user: string,
    client?: SupabaseClient,
    signal?: AbortSignal,
) {
    const db = client ?? (await createSupabaseServiceClient());
    const timeout = queryTimeout(signal);
    const rows = await collectRows(
        (from, to) =>
            db
                .from("redbark_category")
                .select(
                    "id,user_redbark_id,name,parent_id,source_parent_id,position,color,icon,tabler_icon,archived,changed_at,user_redbark!redbark_category_user_redbark_id_fkey!inner(user)",
                )
                .eq("user_redbark.user", user)
                .is("deleted_at", null)
                .order("changed_at", { ascending: false })
                .order("user_redbark_id")
                .order("id")
                .range(from, to)
                .abortSignal(timeout),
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
                group: group.name as string,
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
