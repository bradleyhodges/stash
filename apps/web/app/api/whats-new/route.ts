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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const runningVersion = normalizeVersion(version);

function failure(error: unknown) {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("whats_new", error);

    return NextResponse.json(
        { error: "Release notes state is temporarily unavailable" },
        { status: 503, headers },
    );
}

export async function GET() {
    try {
        const lastSeenVersion = await readWhatsNewLastSeen(
            await requireWealthUser(),
            runningVersion,
        );

        return NextResponse.json(
            { runningVersion, lastSeenVersion } satisfies WhatsNewState,
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}

export async function POST(request: NextRequest) {
    try {
        const userId = await requireWealthUser();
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
                { status: 403, headers },
            );
        await saveWhatsNewLastSeen(userId, runningVersion);

        return NextResponse.json(
            {
                runningVersion,
                lastSeenVersion: runningVersion,
            } satisfies WhatsNewState,
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
