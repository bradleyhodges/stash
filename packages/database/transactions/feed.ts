import "server-only";
import { z } from "zod";
import { queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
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

export type TransactionFeedRow = z.infer<typeof feedPageSchema>["rows"][number];
export interface TransactionFeedIdentity {
    id: string;
    accountId: string;
    connectionId: string;
}

/** Page logical entries in the owned cache; a confirmed pair is one entry with two rows. */
export async function readTransactionFeed(
    db: SupabaseClient,
    user: string,
    filters: TransactionSelection & { page: number; limit: number },
    selection?: TransactionFeedIdentity[],
    signal?: AbortSignal,
) {
    const result = await db
        .rpc("stash_transaction_feed", {
            p_user: user,
            p_accounts: selectedAccounts(filters),
            p_direction: filters.direction ?? "any",
            p_search: filters.search ?? "",
            p_page: filters.page,
            p_limit: filters.limit,
            ...(selection && {
                p_selection: selection.map((row) => ({
                    id: row.id,
                    account_id: row.accountId,
                    user_redbark_id: row.connectionId,
                })),
            }),
        })
        .abortSignal(queryTimeout(signal));
    return feedPageSchema.parse(queryData(result));
}
