import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { merchantDetails } from "@repo/database/merchants/identity";

/** Match the existing private logo ownership boundary; never use transaction/payee text as brand identity. */
export async function ownedMerchantIdentity(
    actor: string,
    merchantId: string,
    signal: AbortSignal,
) {
    const row = await queryOne<{ identity: unknown }>(
        getDatabase(),
        sql`
        select m.identity from stash.merchant m where m.id=${merchantId} and exists (
            select 1 from stash.redbark_transaction t
            join stash.user_redbark c on c.id=t.user_redbark_id
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            where t.merchant_id=m.id and c."user"=${actor} and a."user"=${actor}
                and t.deleted_at is null and a.deleted_at is null
        )`,
        signal,
    );

    return merchantDetails(row?.identity);
}
