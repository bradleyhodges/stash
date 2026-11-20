import { DomainError } from "@repo/database/query";
import {
    readCalendarPreferences,
    saveCalendarPreferences,
} from "@repo/database/wealth/calendar-preferences";
import { financialCalendarSchema } from "@repo/shared/wealth/financial-calendar";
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

/** Preserve expected failures while keeping operational diagnostics server-side. */
const failure = (error: unknown) => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );

    reportWealthFailure("calendar-preferences", error);
    return NextResponse.json(
        {
            error: "Your calendar preferences are temporarily unavailable. Try again shortly.",
        },
        { status: 503, headers },
    );
};

/** Read only the signed-in account's effective financial calendar. */
export const GET = async () => {
    try {
        const userId = await requireWealthUser();
        return NextResponse.json(await readCalendarPreferences(userId), {
            headers,
        });
    } catch (error) {
        return failure(error);
    }
};

/** Validate the session, request origin, CSRF token and bounded payload before persisting. */
export const POST = async (request: NextRequest) => {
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

        const parsed = financialCalendarSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                {
                    error: "Choose a valid financial-year start date and time zone",
                },
                { status: 400, headers },
            );

        return NextResponse.json(
            await saveCalendarPreferences(userId, parsed.data),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
};
