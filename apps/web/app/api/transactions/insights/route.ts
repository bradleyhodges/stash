import { DomainError } from "@repo/database/query";
import {
    privateTransactionFilters,
    publicCashFlow,
} from "@repo/database/records/wire/transactions";
import { transactionQueryInput } from "@repo/database/transactions/filters";
import { readCashFlow } from "@repo/database/transactions/insights";
import { type NextRequest, NextResponse } from "next/server";
import { cashFlowFilters } from "@/lib/transactions/schemas";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the signed-in owner's cash flow using a bounded range and the selected filters.
 *
 * @param request - The request carrying the date range, filters and cancellation signal.
 *
 * @returns Private cash flow information or a safe error.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Validate date and filter limits before reading the owner's cash flow
        const parsed = cashFlowFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                {
                    error: "Choose valid start and end dates, up to 366 days apart.",
                },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            publicCashFlow(
                await readCashFlow(
                    user,
                    privateTransactionFilters(parsed.data),
                    request.signal,
                ),
            ),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("cash_flow_request", error);

        return NextResponse.json(
            {
                error: "Cash flow is temporarily unavailable. Please try again.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
