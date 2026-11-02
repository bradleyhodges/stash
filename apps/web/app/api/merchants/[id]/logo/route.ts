import { getSession } from "@repo/auth";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { readMerchantLogo } from "@repo/database/merchants/logo-cache";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
import { captureSentryException } from "@repo/observability/error";

import { merchantLogoResponse } from "@/lib/merchantLogoResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Serve existing database bytes only; application traffic never calls a logo provider. */
export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;

        return await merchantLogoResponse(
            request,
            fromPublicId("merchant", id),
            {
                async userId() {
                    return (await getSession())?.user?.id ?? null;
                },
                async ownsMerchant(userId, merchantId) {
                    const row = await queryOne<{ id: string }>(
                        getDatabase(),
                        sql`
                        select t.id from stash.redbark_transaction t
                        join stash.user_redbark c on c.id=t.user_redbark_id
                        join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
                        where t.merchant_id=${merchantId} and c."user"=${userId} and a."user"=${userId}
                          and t.deleted_at is null and a.deleted_at is null limit 1`,
                        AbortSignal.timeout(10_000),
                    );

                    return row !== null;
                },
                load: readMerchantLogo,
            },
        );
    } catch (error) {
        if (error instanceof IdentifierError)
            return new Response(null, {
                status: 400,
                headers: { "cache-control": "private, no-store" },
            });
        captureSentryException(new Error("Merchant logo unavailable"), {
            tags: { feature: "merchant.logo" },
        });

        return new Response(null, {
            status: 503,
            headers: { "cache-control": "private, no-store" },
        });
    }
}
