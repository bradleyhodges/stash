import { readBillMatchingRules } from "@repo/database/budget-matching/read";
import { writeBillMatching } from "@repo/database/budget-matching/write";
import { DomainError } from "@repo/database/query";
import {
    privateMatchingCommand,
    publicMatchingResult,
    publicMatchingState,
} from "@repo/database/records/wire/budget";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import { billMatchingCommandSchema } from "@/lib/wealth/budget-schemas";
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
 * Reads the owner's bill matching rules and translates stored identifiers for the client.
 *
 * @returns The owner's private bill matching state or a safe error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        return NextResponse.json(
            publicMatchingState(
                await readBillMatchingRules(await requireWealthUser()),
            ),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Executes a validated bill matching command for the signed-in owner.
 *
 * @param request - The request with a matching command and CSRF proof.
 *
 * @returns The command result with public identifiers, or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Check the configured origin and CSRF token before parsing matching conditions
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

        const parsed = billMatchingCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            throw new DomainError("Check the bill matching conditions", 400);

        // Translate between public IDs at the boundary and storage IDs in the repository
        return NextResponse.json(
            publicMatchingResult(
                await writeBillMatching(
                    user,
                    privateMatchingCommand(parsed.data),
                ),
            ),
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
    if (error instanceof DomainError || error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("budget_matching", error);

    return NextResponse.json(
        {
            error: "Bill matching is temporarily unavailable. Retry using the same request.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
