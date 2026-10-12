import { getSession } from "@repo/auth";
import { createSupabaseServiceClient } from "@repo/database";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
import { captureSentryException } from "@repo/observability/error";
import { merchantLogoResponse } from "@/lib/merchant-logo-response";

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
                    const db = await createSupabaseServiceClient();
                    const { data, error } = await db
                        .from("redbark_transaction")
                        .select("id,user_redbark!inner(user)")
                        .eq("merchant_id", merchantId)
                        .eq("user_redbark.user", userId)
                        .is("deleted_at", null)
                        .limit(1)
                        .abortSignal(AbortSignal.timeout(10_000));
                    if (error) throw new Error("merchant_access_failed");
                    return Boolean(data?.length);
                },
                async load(merchantId) {
                    const db = await createSupabaseServiceClient();
                    const { data, error } = await db
                        .from("merchant_logo")
                        .select("content,content_type,sha256")
                        .eq("merchant_id", merchantId)
                        .gt("expires_at", new Date().toISOString())
                        .abortSignal(AbortSignal.timeout(10_000))
                        .maybeSingle();
                    if (error) throw new Error("merchant_logo_failed");
                    return data;
                },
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
