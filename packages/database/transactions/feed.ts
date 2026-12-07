import "server-only";

import { z } from "zod";
import { queryOne, sql } from "../drizzle/query";
import { queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import { selectedAccounts, type TransactionSelection } from "./filters";

const nullableText = z.string().nullable();

const feedPageSchema = z.object({
    page: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalEntries: z.number().int().nonnegative(),
    rows: z
        .array(
            z.object({
                id: z.string(),
                user_redbark_id: z.string(),
                account_id: z.string(),
                date: nullableText,
                description: nullableText,
                merchant_name: nullableText,
                merchant_id: nullableText,
                amount: z.number().nullable(),
                currency: nullableText,
                status: nullableText,
                category_id: nullableText,
                transfer_counterpart_id: nullableText,
                transfer_counterpart_connection_id: nullableText,
                transfer_counterpart_account_id: nullableText,
                presentation_transfer_account_id: nullableText,
                presentation_transfer_connection_id: nullableText,
            }),
        )
        .max(400),
});

type TransactionFeedPage = z.infer<typeof feedPageSchema>;

export type TransactionFeedRow = TransactionFeedPage["rows"][number];

export interface TransactionFeedIdentity {
    id: string;
    accountId: string;
    connectionId: string;
}

/**
 * Reads a page of logical transaction entries from the owner's bank cache.
 *
 * @param db - The database client for the read.
 * @param user - The owner of the bank records.
 * @param filters - Account, search, direction and pagination constraints.
 * @param selection - Optional transaction identities to include.
 * @param signal - Optional cancellation for the query.
 *
 * @returns A validated page where a confirmed transfer pair counts as a single entry.
 */
export const readTransactionFeed = async (
    db: DatabaseClient,
    user: string,
    filters: TransactionSelection & { page: number; limit: number },
    selection?: TransactionFeedIdentity[],
    signal?: AbortSignal,
): Promise<TransactionFeedPage> => {
    // Pass the complete bank identity since transaction IDs can repeat across accounts
    const selected = selection?.map((row) => ({
        id: row.id,
        account_id: row.accountId,
        user_redbark_id: row.connectionId,
    }));

    const result = await queryOne<{ data: unknown }>(
        db,
        sql`select stash.stash_transaction_feed(p_user => ${user}, p_accounts => ${sql.param(selectedAccounts(filters))}::text[], p_direction => ${filters.direction ?? "any"}, p_search => ${filters.search ?? ""}, p_page => ${filters.page}, p_limit => ${filters.limit}, p_selection => ${sql.param(selected ?? null)}::jsonb) as data`,
        queryTimeout(signal),
    );

    return feedPageSchema.parse(result?.data);
};
