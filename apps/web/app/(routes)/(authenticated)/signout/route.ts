import { type NextRequest, NextResponse } from "next/server";

import { CSRF_COOKIE_NAME, readPortalCsrfToken } from "@/lib/auth/csrf-token";
import {
    readBoundedBody,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SIGNOUT_REDIRECT_PATH = "/auth?signed_out=true";
const AUTH_COOKIE_NAMES = [
    "next-auth.session-token",
    "__Secure-next-auth.session-token",
    "next-auth.callback-url",
    "__Secure-next-auth.callback-url",
    "next-auth.csrf-token",
    "__Host-next-auth.csrf-token",
];
const SESSION_COOKIE_CHUNK = /^(?:__Secure-)?next-auth\.session-token\.\d+$/;

/** Keep bookmarked and prefetched sign-out URLs read-only until the user confirms. */
export const GET = (): NextResponse =>
    new NextResponse(null, {
        status: 303,
        headers: {
            "Cache-Control": "private, no-store",
            Location:
                "/api/auth/signout?callbackUrl=%2Fauth%3Fsigned_out%3Dtrue",
        },
    });

export const HEAD = GET;

/** Expire recognised authentication cookies only after validating the submitted form. */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    const cookie = readPortalCsrfToken(request.cookies.get(CSRF_COOKIE_NAME));
    const deny = () =>
        new NextResponse(
            "Return to Stash and reload the page before signing out.",
            {
                status: 403,
            },
        );
    if (!cookie) return deny();

    const type = request.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase();
    if (type !== "application/x-www-form-urlencoded")
        return new NextResponse("Send a sign-out form.", { status: 415 });

    try {
        // A native form only submits the token. Reject ambiguous fields and bound the body before parsing.
        if (!(await validConfiguredWealthOrigin(request))) return deny();
        const fields = new URLSearchParams(
            await readBoundedBody(request, 1024),
        );
        const tokens = fields.getAll("csrfToken");
        if (tokens.length !== 1 || !validWealthCsrf(cookie, tokens[0]))
            return deny();
    } catch (error) {
        if (!(error instanceof WealthAccessError)) throw error;
        return new NextResponse(error.message, { status: error.status });
    }

    // Relative redirects preserve the public origin when Next runs behind the core proxy.
    const response = new NextResponse(null, {
        status: 303,
        headers: {
            "Cache-Control": "private, no-store",
            Location: SIGNOUT_REDIRECT_PATH,
        },
    });

    const cookieNames = new Set(AUTH_COOKIE_NAMES);
    for (const { name } of request.cookies.getAll()) {
        if (SESSION_COOKIE_CHUNK.test(name)) cookieNames.add(name);
    }
    for (const name of cookieNames) {
        // Prefixed cookies require Secure even when expiring them.
        response.cookies.delete({
            name,
            path: "/",
            secure: name.startsWith("__Secure-") || name.startsWith("__Host-"),
        });
    }

    return response;
};
