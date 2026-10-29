import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    wealthCommandSchema,
    wealthReadQuerySchema,
} from "@/lib/wealth/schemas";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import {
    executeWealthCommand,
    readWealthState,
    reportWealthFailure,
    requireWealthUser,
} from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function failure(error: unknown) {
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("request", error);

    return NextResponse.json(
        { error: "Financial data is temporarily unavailable" },
        { status: 503, headers },
    );
}

export async function GET(request: NextRequest) {
    try {
        const userId = await requireWealthUser();
        const query = wealthReadQuerySchema.safeParse(
            Object.fromEntries(request.nextUrl.searchParams),
        );
        if (!query.success)
            return NextResponse.json(
                {
                    error: "Use a supported scope, page >= 1 and limit between 1 and 200",
                },
                { status: 400, headers },
            );

        return NextResponse.json(
            query.data.scope === undefined
                ? await readWealthState(
                      userId,
                      query.data.page,
                      query.data.limit,
                  )
                : await readWealthState(
                      userId,
                      query.data.page,
                      query.data.limit,
                      query.data.scope,
                  ),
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
        ) {
            return NextResponse.json(
                { error: "Reload the page and try again" },
                { status: 403, headers },
            );
        }
        const parsed = wealthCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success) {
            const fieldErrors: Record<string, string[]> = {};
            for (const issue of parsed.error.issues) {
                const field = issue.path.join(".") || "form";
                fieldErrors[field] ??= [];
                fieldErrors[field].push(issue.message);
            }

            return NextResponse.json(
                { error: "Check the highlighted fields", fieldErrors },
                { status: 400, headers },
            );
        }

        return NextResponse.json(
            await executeWealthCommand(userId, parsed.data),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
