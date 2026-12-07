import type { MerchantJob } from "@repo/shared/merchants/schemas";
import type { Transaction } from "../transaction";

export interface MerchantCooldown {
    stage: MerchantJob["stage"];
    retryAt: string;
}

/**
 * Finds the durable deadline for each workflow stage paused by a provider quota.
 *
 * @param sql - The transaction reading the enrichment queue.
 *
 * @returns Active cooldowns ordered by stage.
 */
export const merchantCooldowns = async (
    sql: Transaction,
): Promise<MerchantCooldown[]> => {
    const rows = await sql<{ stage: MerchantJob["stage"]; retry_at: string }[]>`
        select stage,max(available_at)::text as retry_at
        from stash.merchant_enrichment_job
        where last_error='provider_insufficient_quota' and available_at>now()
        group by stage order by stage`;

    return rows.map((row) => ({
        stage: row.stage,
        retryAt: new Date(row.retry_at).toISOString(),
    }));
};
