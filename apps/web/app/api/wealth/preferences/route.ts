import { DomainError } from "@repo/database/query";
import {
    readWealthPreferences,
    saveWealthPreferences,
} from "@repo/database/wealth/preferences";
import { wealthPreferencesSchema } from "@repo/shared/wealth/preferences-schema";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the signed-in owner's wealth preferences.
 *
 * @returns The private preferences or a safe error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        return NextResponse.json(await readWealthPreferences(userId), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates and saves the owner's wealth preferences, including whether to use historical rate scenarios.
 *
 * @param request - The request carrying the preference update and CSRF proof.
 *
 * @returns The saved preferences or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        // Validate browser-origin proof before reading the preferences payload
        if (
            !(await validConfiguredWealthOrigin(request)) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            return NextResponse.json(
                { error: "Reload the page and try again" },
                { status: 403, headers: PRIVATE_HEADERS },
            );

        const parsed = wealthPreferencesSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose whether to use historical rate scenarios" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            await saveWealthPreferences(userId, parsed.data),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Preserves safe access or domain errors and reports other failures internally.
 *
 * @param error - The failure raised while serving the route.
 *
 * @returns The route's private error response.
 */
const failure = (error: unknown): NextResponse => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("preferences", error);

    return NextResponse.json(
        {
            error: "Your preferences are temporarily unavailable. Try again shortly.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
