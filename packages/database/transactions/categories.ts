import "server-only";

import { MAX_TRANSACTION_CATEGORY_ROWS } from "@repo/shared/transactions/category-limits";
import type { TransactionCategory } from "@repo/shared/transactions/types";
import { type DatabaseReader, queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient } from "../server";

/** Reads the owner's selectable leaves, including presets before any bank is connected. */
export const readTransactionCategories = async (
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<TransactionCategory[]> => {
    const db = client ?? (await createDatabaseClient());
    const timeout = queryTimeout(signal);

    // Keep group and category positions stable across pages, even with identical positions
    return collectRows(
        (from, to) =>
            queryResult<TransactionCategory>(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (
                    select c.id, c.name, g.name as "group", nullif(trim(coalesce(c.colour, g.colour)), '') as colour,
                        nullif(trim(c.icon), '') as icon, c.tabler_icon as "tablerIcon", c.preset
                    from stash."category" c join stash.category g
                        on g."user" = c."user" and g.id = c.parent_id and g.parent_id is null
                    where c."user" = ${user}
                    order by g.position, g.name, c.position, c.name
                    limit ${to - from + 1} offset ${from}
                ) q`,
                timeout,
            ),
        MAX_TRANSACTION_CATEGORY_ROWS,
    );
};

type CategoryLink = {
    id: string;
    user_redbark_id: string;
    categoryId: string | null;
    sourceName: string | null;
    isTransfer: boolean;
};

/** Resolves every connection-specific Redbark category key to a single Stash choice. */
export const readTransactionCategoryCatalogue = async (
    user: string,
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<{ rows: CategoryLink[]; categories: TransactionCategory[] }> => {
    const db = client ?? (await createDatabaseClient());
    const timeout = queryTimeout(signal);

    // Transfer detection follows the original source even after the owner renames a label
    const [categories, rows] = await Promise.all([
        readTransactionCategories(user, db, timeout),
        collectRows(
            (from, to) =>
                queryResult<CategoryLink>(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (
                        select r.id, r.user_redbark_id, r.stash_category_id as "categoryId",
                            r.name as "sourceName", coalesce(r.name ilike '%transfer%', false) as "isTransfer"
                        from stash."redbark_category" r join stash.user_redbark u on u.id = r.user_redbark_id
                        where u."user" = ${user} and r.deleted_at is null
                        order by r.id limit ${to - from + 1} offset ${from}
                    ) q`,
                    timeout,
                ),
            MAX_TRANSACTION_CATEGORY_ROWS,
        ),
    ]);

    return { rows, categories };
};
