import { getSession } from "@repo/auth";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { readMerchantLogo } from "@repo/database/merchants/logo-cache";
import { captureSentryException } from "@repo/observability/error";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/shared/records/identifiers";
import { merchantLogoResponse } from "@/lib/merchantLogoResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_ERROR_HEADERS = { "cache-control": "private, no-store" };

const OWNERSHIP_QUERY_TIMEOUT_MS = 10_000;

/**
 * Serves cached logo bytes only after checking that the merchant belongs to the caller's transaction data.
 *
 * @param request - The private image request, including any conditional cache validator.
 * @param context - The route context containing the public merchant ID.
 *
 * @returns The authorized image, conditional response or an empty error response.
 */
export const GET = async (
    request: Request,
    context: RouteContext<"/api/merchants/[id]/logo">,
): Promise<Response> => {
    try {
        const { id } = await context.params;

        return await merchantLogoResponse(
            request,
            fromPublicId("merchant", id),
            {
                userId: async () => (await getSession())?.user?.id ?? null,
                ownsMerchant,
                load: readMerchantLogo,
            },
        );
    } catch (error) {
        if (error instanceof IdentifierError)
            return new Response(null, {
                status: 400,
                headers: PRIVATE_ERROR_HEADERS,
            });

        captureSentryException(new Error("Merchant logo unavailable"), {
            tags: { feature: "merchant.logo" },
        });

        return new Response(null, {
            status: 503,
            headers: PRIVATE_ERROR_HEADERS,
        });
    }
};

/**
 * Checks for a non-deleted transaction in an account and connection owned by the caller.
 *
 * @param userId - The authenticated owner ID.
 * @param merchantId - The validated merchant ULID.
 *
 * @returns Whether the caller can read the cached merchant logo.
 */
const ownsMerchant = async (
    userId: string,
    merchantId: string,
): Promise<boolean> => {
    const row = await queryOne<{ id: string }>(
        getDatabase(),
        sql`
                        select t.id from stash.redbark_transaction t
                        join stash.user_redbark c on c.id=t.user_redbark_id
                        join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
                        where t.merchant_id=${merchantId} and c."user"=${userId} and a."user"=${userId}
                          and t.deleted_at is null and a.deleted_at is null limit 1`,
        AbortSignal.timeout(OWNERSHIP_QUERY_TIMEOUT_MS),
    );

    return row !== null;
};
