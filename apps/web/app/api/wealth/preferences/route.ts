import { DomainError } from "@repo/database/query";
import {
    readWealthPreferences,
    saveWealthPreferences,
} from "@repo/database/wealth/preferences";
import { wealthPreferencesSchema } from "@repo/database/wealth/preferences-schema";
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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function failure(error: unknown) {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("preferences", error);

    return NextResponse.json(
        {
            error: "Your preferences are temporarily unavailable. Try again shortly.",
        },
        { status: 503, headers },
    );
}

export async function GET() {
    try {
        const userId = await requireWealthUser();

        return NextResponse.json(await readWealthPreferences(userId), {
            headers,
        });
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
                { error: "Reload the page and try again" },
                { status: 403, headers },
            );
        const parsed = wealthPreferencesSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose whether to use historical rate scenarios" },
                { status: 400, headers },
            );

        return NextResponse.json(
            await saveWealthPreferences(userId, parsed.data),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
