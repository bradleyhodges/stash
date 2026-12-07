import {
    fromPublicId,
    IdentifierError,
} from "@repo/shared/records/identifiers";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readPropertyCover,
    removePropertyCover,
    savePropertyCover,
} from "@/lib/wealth/property-cover-server";
import {
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};

/**
 * Serves a property cover through the owner-scoped image reader.
 *
 * @param _request - The request, unused because access is resolved from the session.
 * @param context - The route context containing the public property ID.
 *
 * @returns The private WebP response or an access, identifier or service error.
 */
export const GET = async (
    _request: NextRequest,
    context: RouteContext<"/api/properties/[id]/cover">,
): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();
        const { id } = await context.params;

        return new NextResponse(
            await readPropertyCover(user, fromPublicId("property", id)),
            {
                headers: { ...PRIVATE_HEADERS, "Content-Type": "image/webp" },
            },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates the request scope before saving a property cover for its owner.
 *
 * @param request - The cover upload request with CSRF proof.
 * @param context - The route context containing the public property ID.
 *
 * @returns The save result or a private error.
 */
export const PUT = async (
    request: NextRequest,
    context: RouteContext<"/api/properties/[id]/cover">,
): Promise<NextResponse> => {
    try {
        const user = await requireMutationUser(request);
        const { id } = await context.params;

        return NextResponse.json(
            await savePropertyCover(
                user,
                fromPublicId("property", id),
                request,
            ),
            {
                headers: PRIVATE_HEADERS,
            },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates the request scope before removing a property cover for its owner.
 *
 * @param request - The delete request with CSRF proof.
 * @param context - The route context containing the public property ID.
 *
 * @returns The removal result or a private error.
 */
export const DELETE = async (
    request: NextRequest,
    context: RouteContext<"/api/properties/[id]/cover">,
): Promise<NextResponse> => {
    try {
        const user = await requireMutationUser(request);
        const { id } = await context.params;

        return NextResponse.json(
            await removePropertyCover(user, fromPublicId("property", id)),
            {
                headers: PRIVATE_HEADERS,
            },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Authorizes a cover mutation before reading the upload or calling the owner-scoped writer.
 *
 * @param request - The browser request carrying origin and CSRF evidence.
 *
 * @returns The authenticated owner ID.
 *
 * @throws {WealthAccessError} If access, the configured origin or the CSRF token is invalid.
 */
const requireMutationUser = async (request: NextRequest): Promise<string> => {
    const user = await requireWealthUser();

    if (
        !(await validConfiguredWealthOrigin(request)) ||
        !validWealthCsrf(
            request.cookies.get(CSRF_COOKIE_NAME)?.value,
            request.headers.get(PORTAL_CSRF_HEADER),
        )
    )
        throw new WealthAccessError("Reload the page and try again", 403);

    return user;
};

/**
 * Preserves invalid-ID and access statuses while keeping storage failures in the application log.
 *
 * @param error - The failure raised while serving the route.
 *
 * @returns The route's private error response.
 */
const failure = (error: unknown): NextResponse => {
    if (error instanceof IdentifierError)
        return NextResponse.json(
            { error: error.message },
            { status: 400, headers: PRIVATE_HEADERS },
        );
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("property_cover_request", error);

    return NextResponse.json(
        {
            error: "The cover photo could not be updated or loaded. Please try again.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
