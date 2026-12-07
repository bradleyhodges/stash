import { type NextRequest, NextResponse } from "next/server";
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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the signed-in owner's wealth state and optional view scope.
 *
 * @param request - The request carrying supported scope and pagination options.
 *
 * @returns Private financial data or a safe validation, access or service error.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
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
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Keep the default read for requests that omit scope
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
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates an owner-scoped wealth command and returns errors grouped for the form.
 *
 * @param request - The request carrying a wealth command and CSRF proof.
 *
 * @returns The command result or a private error with applicable field details.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        // Authorize the browser request before consuming financial command data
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

        const parsed = wealthCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success) {
            // Match nested validation issues to the editor's field names
            const fieldErrors: Record<string, string[]> = {};
            for (const issue of parsed.error.issues) {
                const field = issue.path.join(".") || "form";
                fieldErrors[field] ??= [];
                fieldErrors[field].push(issue.message);
            }

            return NextResponse.json(
                { error: "Check the highlighted fields", fieldErrors },
                { status: 400, headers: PRIVATE_HEADERS },
            );
        }

        return NextResponse.json(
            await executeWealthCommand(userId, parsed.data),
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
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("request", error);

    return NextResponse.json(
        { error: "Financial data is temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
