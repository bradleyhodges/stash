import { DomainError } from "@repo/database/query";
import {
    readWhatsNewLastSeen,
    saveWhatsNewLastSeen,
} from "@repo/database/whats-new";
import type { WhatsNewState } from "@repo/shared/release-notes";
import { normalizeVersion } from "@repo/shared/release-version";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";
import { version } from "../../../../../package.json";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};
const RUNNING_VERSION = normalizeVersion(version);

/** Reads the version already seen by the authenticated user. */
export const GET = async (): Promise<NextResponse> => {
    try {
        const lastSeenVersion = await readWhatsNewLastSeen(
            await requireWealthUser(),
            RUNNING_VERSION,
        );

        return NextResponse.json(
            {
                runningVersion: RUNNING_VERSION,
                lastSeenVersion,
            } satisfies WhatsNewState,
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Marks the running version's release notes as seen for this user.
 *
 * @param request - The dismissal request with the portal CSRF token.
 *
 * @returns The saved release notes state or a safe error response.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        // Require the configured origin and CSRF token before recording the dismissal
        if (
            !(await validConfiguredWealthOrigin(request)) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            return NextResponse.json(
                {
                    error: "Reload this page and try again",
                    code: "csrf_invalid",
                },
                { status: 403, headers: PRIVATE_HEADERS },
            );

        await saveWhatsNewLastSeen(userId, RUNNING_VERSION);

        return NextResponse.json(
            {
                runningVersion: RUNNING_VERSION,
                lastSeenVersion: RUNNING_VERSION,
            } satisfies WhatsNewState,
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/** Keeps unexpected release notes errors out of the settings response. */
const failure = (error: unknown): NextResponse => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("whats_new", error);

    return NextResponse.json(
        { error: "Release notes state is temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
