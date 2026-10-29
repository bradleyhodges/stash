import { getSession } from "@repo/auth";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
import { captureSentryException } from "@repo/observability/error";

import { employerLogo } from "@/lib/income/employer-logo";
import { merchantLogoResponse } from "@/lib/merchantLogoResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reuses private cached image serving; no provider call occurs on a page view. */
export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const headers = { "cache-control": "private, no-store", vary: "Cookie" };
    try {
        const user = (await getSession())?.user?.id;
        if (!user) return new Response(null, { status: 401, headers });
        const logo = await employerLogo(
            user,
            fromPublicId("employer", (await context.params).id),
        );
        if (!logo) return new Response(null, { status: 404, headers });

        return await merchantLogoResponse(request, logo.merchantId, {
            userId: async () => user,
            // employerLogo already verified the caller's employment and employer ownership.
            ownsMerchant: async () => true,
            load: async () => logo,
        });
    } catch (error) {
        if (error instanceof IdentifierError)
            return new Response(null, { status: 400, headers });
        captureSentryException(new Error("Employer logo unavailable"), {
            tags: { feature: "employer.logo" },
        });

        return new Response(null, { status: 503, headers });
    }
}
