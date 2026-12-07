import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import {
    type MerchantDetails,
    merchantDetails,
} from "@repo/database/merchants/identity";

/**
 * Resolves a recognized merchant identity within the current actor's accounts.
 *
 * @param actor - The authenticated owner of the connection and account.
 * @param merchantId - The private merchant identifier.
 * @param signal - The lifetime of the originating logo request.
 *
 * @returns The recognized stored identity or null if the actor cannot access it.
 */
export const ownedMerchantIdentity = async (
    actor: string,
    merchantId: string,
    signal: AbortSignal,
): Promise<MerchantDetails | null> => {
    // Require a current transaction on a connection and account both owned by the actor
    const row = await queryOne<{ identity: unknown }>(
        getDatabase(),
        sql`
        select m.identity from stash.merchant m where m.id=${merchantId}
        and m.identity->>'source' in ('openai','brandfetch_transaction','txn_merchant') and exists (
            select 1 from stash.redbark_transaction t
            join stash.user_redbark c on c.id=t.user_redbark_id
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            where t.merchant_id=m.id and c."user"=${actor} and a."user"=${actor}
                and t.deleted_at is null and a.deleted_at is null
        )`,
        signal,
    );

    return merchantDetails(row?.identity);
};
