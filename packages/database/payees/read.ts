import "server-only";

import {
    type PayeeListInput,
    payeeListSchema,
} from "@repo/shared/payees/schemas";
import type { PayeeList } from "@repo/shared/payees/types";
import { queryResult, sql } from "../drizzle/query";
import { queryData, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import { inTransaction, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";

/** Search and counts are scoped to the session owner, including archived references. */
export function readPayees(
    user: string,
    input: PayeeListInput,
): Promise<PayeeList> {
    return inTransaction(
        (sql) => readPayeesInTransaction(sql, user, input),
        "repeatable read",
    );
}

export async function readPayeesInTransaction(
    sql: Transaction,
    user: string,
    input: PayeeListInput,
): Promise<PayeeList> {
    const { search, status, page, limit } = payeeListSchema.parse(input);
    const condition = sql`p."user"=${user}
            and (${status}='all' or (${status}='active' and p.archived_at is null) or (${status}='archived' and p.archived_at is not null)
                or (${status}='unused' and p.archived_at is null and not exists (
                    select 1 from stash.budget_assignment a where a."user"=${user} and a.payee_id=p.id)))
            and strpos(p.normalized_name,lower(btrim(regexp_replace(${search}, '[[:space:]]+', ' ', 'g'))))>0`;
    const rows = await sql<
        {
            id: string;
            name: string;
            archived_at: string | null;
            budget_item_count: number;
        }[]
    >`
            select p.id,p.name,p.archived_at,
                (select count(*)::int from stash.budget_assignment a where a."user"=${user} and a.payee_id=p.id) as budget_item_count
            from stash.payee p where ${condition}
            order by p.normalized_name,p.id limit ${limit} offset ${(page - 1) * limit}`;
    const [count] = await sql<
        { total: number }[]
    >`select count(*)::int as total from stash.payee p where ${condition}`;
    const total = count?.total ?? 0;

    return {
        payees: rows.map((row) => ({
            id: row.id,
            name: row.name,
            archivedAt: row.archived_at,
            budgetItemCount: row.budget_item_count,
        })),
        pagination: { page, limit, total, hasMore: page * limit < total },
    };
}

/** Archived names remain available to existing linked budget items. */
export async function readPayeeNames(
    client: DatabaseClient,
    user: string,
    ids: string[],
    signal?: AbortSignal,
) {
    const names = new Map<string, string>();
    const uniqueIds = [...new Set(ids)];
    // Bound URL length as well as concurrent requests for large budget collections.
    for (let start = 0; start < uniqueIds.length; start += 500) {
        const batches: string[][] = [];
        for (
            let offset = start;
            offset < Math.min(start + 500, uniqueIds.length);
            offset += 100
        )
            batches.push(uniqueIds.slice(offset, offset + 100));
        const results = await Promise.all(
            batches.map(async (batch) =>
                queryData(
                    await queryResult<Pick<Tables<"payee">, "id" | "name">>(
                        client,
                        sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name" from stash."payee" t  where t."user" = ${user} and t."id" = any(${sql.param(batch)}) limit ${100} offset ${0}) q`,
                        queryTimeout(signal),
                    ),
                ),
            ),
        );
        for (const rows of results)
            for (const row of rows ?? []) names.set(row.id, row.name);
    }

    return names;
}
