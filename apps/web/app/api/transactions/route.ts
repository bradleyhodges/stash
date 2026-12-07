import { DomainError } from "@repo/database/query";
import {
    privateTransactionCommand,
    privateTransactionFilters,
    publicSuggestionState,
    publicTransactionState,
} from "@repo/database/records/wire/transactions";
import { transactionQueryInput } from "@repo/database/transactions/filters";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    transactionCommand,
    transactionFilters,
} from "@/lib/transactions/schemas";
import {
    readSuggestions,
    readTransactions,
    updateTransactions,
} from "@/lib/transactions/server";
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
 * Reads the signed-in owner's transaction page or suggestions.
 *
 * @param request - The request selecting the view and transaction filters.
 *
 * @returns The requested view with public identifiers or a private error.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // The suggestions view reads the owner's saved suggestion state directly
        if (request.nextUrl.searchParams.get("view") === "suggestions")
            return NextResponse.json(
                publicSuggestionState(await readSuggestions(user)),
                { headers: PRIVATE_HEADERS },
            );

        const parsed = transactionFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the search filters and date range" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Decode public filters for the repository and carry the request's cancellation signal
        return NextResponse.json(
            publicTransactionState(
                await readTransactions(
                    user,
                    privateTransactionFilters(parsed.data),
                    request.signal,
                ),
            ),
            {
                headers: PRIVATE_HEADERS,
            },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates browser-origin protection and a transaction command before applying it.
 *
 * @param request - The request carrying a transaction command and CSRF proof.
 *
 * @returns The update result or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Authorize the browser request before reading its transaction command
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

        const parsed = transactionCommand.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the required fields and try again" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Unwrap public identifiers before applying the update for the authenticated owner
        return NextResponse.json(
            await updateTransactions(
                user,
                privateTransactionCommand(parsed.data),
            ),
            {
                headers: PRIVATE_HEADERS,
            },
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

    reportWealthFailure("transactions_request", error);

    return NextResponse.json(
        { error: "Transactions are temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
