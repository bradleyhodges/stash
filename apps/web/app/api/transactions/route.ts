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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
function failure(error: unknown) {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("transactions_request", error);

    return NextResponse.json(
        { error: "Transactions are temporarily unavailable" },
        { status: 503, headers },
    );
}
export async function GET(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        if (request.nextUrl.searchParams.get("view") === "suggestions")
            return NextResponse.json(
                publicSuggestionState(await readSuggestions(user)),
                { headers },
            );
        const parsed = transactionFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the search filters and date range" },
                { status: 400, headers },
            );

        return NextResponse.json(
            publicTransactionState(
                await readTransactions(
                    user,
                    privateTransactionFilters(parsed.data),
                    request.signal,
                ),
            ),
            {
                headers,
            },
        );
    } catch (error) {
        return failure(error);
    }
}
export async function POST(request: NextRequest) {
    try {
        const user = await requireWealthUser();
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
        const parsed = transactionCommand.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the required fields and try again" },
                { status: 400, headers },
            );

        return NextResponse.json(
            await updateTransactions(
                user,
                privateTransactionCommand(parsed.data),
            ),
            {
                headers,
            },
        );
    } catch (error) {
        return failure(error);
    }
}
