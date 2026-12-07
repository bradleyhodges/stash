import { getSession } from "@repo/auth";
import { captureSentryException } from "@repo/observability/error";
import {
    fromPublicId,
    IdentifierError,
} from "@repo/shared/records/identifiers";
import { employerLogo } from "@/lib/income/employer-logo";
import { merchantLogoResponse } from "@/lib/merchantLogoResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_ERROR_HEADERS = {
    "cache-control": "private, no-store",
    vary: "Cookie",
};

/**
 * Serves an existing cached logo when the caller owns the employer relationship.
 *
 * @param request - The private image request, including any conditional cache validator.
 * @param context - The route context containing the public employer ID.
 *
 * @returns The authorized image, conditional response or an empty error response.
 */
export const GET = async (
    request: Request,
    context: RouteContext<"/api/employers/[id]/logo">,
): Promise<Response> => {
    try {
        const user = (await getSession())?.user?.id;
        if (!user)
            return new Response(null, {
                status: 401,
                headers: PRIVATE_ERROR_HEADERS,
            });

        const { id } = await context.params;
        const logo = await employerLogo(user, fromPublicId("employer", id));
        if (!logo)
            return new Response(null, {
                status: 404,
                headers: PRIVATE_ERROR_HEADERS,
            });

        // Employer ownership was verified by the lookup before serving the image
        return await merchantLogoResponse(request, logo.merchantId, {
            userId: async () => user,
            ownsMerchant: async () => true,
            load: async () => logo,
        });
    } catch (error) {
        if (error instanceof IdentifierError)
            return new Response(null, {
                status: 400,
                headers: PRIVATE_ERROR_HEADERS,
            });

        captureSentryException(new Error("Employer logo unavailable"), {
            tags: { feature: "employer.logo" },
        });

        return new Response(null, {
            status: 503,
            headers: PRIVATE_ERROR_HEADERS,
        });
    }
};
