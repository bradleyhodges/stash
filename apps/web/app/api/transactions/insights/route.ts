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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        const parsed = cashFlowFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                {
                    error: "Choose valid start and end dates, up to 366 days apart.",
                },
                { status: 400, headers },
            );

        return NextResponse.json(
            publicCashFlow(
                await readCashFlow(
                    user,
                    privateTransactionFilters(parsed.data),
                    request.signal,
                ),
            ),
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("cash_flow_request", error);

        return NextResponse.json(
            {
                error: "Cash flow is temporarily unavailable. Please try again.",
            },
            { status: 503, headers },
        );
    }
}
