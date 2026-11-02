import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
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
const headers = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};
interface Context {
    params: Promise<{ id: string }>;
}
function failure(error: unknown) {
    if (error instanceof IdentifierError)
        return NextResponse.json(
            { error: error.message },
            { status: 400, headers },
        );
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("property_cover_request", error);

    return NextResponse.json(
        {
            error: "The cover photo could not be updated or loaded. Please try again.",
        },
        { status: 503, headers },
    );
}
async function mutationUser(request: NextRequest) {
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
}
export async function GET(_request: NextRequest, context: Context) {
    try {
        const user = await requireWealthUser();
        const { id } = await context.params;

        return new NextResponse(
            await readPropertyCover(user, fromPublicId("property", id)),
            {
                headers: { ...headers, "Content-Type": "image/webp" },
            },
        );
    } catch (error) {
        return failure(error);
    }
}
export async function PUT(request: NextRequest, context: Context) {
    try {
        const user = await mutationUser(request);
        const { id } = await context.params;

        return NextResponse.json(
            await savePropertyCover(
                user,
                fromPublicId("property", id),
                request,
            ),
            {
                headers,
            },
        );
    } catch (error) {
        return failure(error);
    }
}
export async function DELETE(request: NextRequest, context: Context) {
    try {
        const user = await mutationUser(request);
        const { id } = await context.params;

        return NextResponse.json(
            await removePropertyCover(user, fromPublicId("property", id)),
            {
                headers,
            },
        );
    } catch (error) {
        return failure(error);
    }
}
