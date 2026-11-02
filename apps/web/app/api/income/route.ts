import { type NextRequest, NextResponse } from "next/server";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    incomeCommandSchema,
    incomeReceiptQuerySchema,
    incomeStateQuerySchema,
} from "@/lib/income/schemas";
import {
    executeIncomeCommand,
    readIncomeReceipts,
    readIncomeState,
} from "@/lib/income/server";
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
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("income_request", error);

    return NextResponse.json(
        { error: "Income is temporarily unavailable" },
        { status: 503, headers },
    );
}
export async function GET(request: NextRequest) {
    try {
        const userId = await requireWealthUser();
        const query = Object.fromEntries(request.nextUrl.searchParams);
        if (query.view === "receipts") {
            const parsed = incomeReceiptQuerySchema.safeParse(query);
            if (!parsed.success)
                return NextResponse.json(
                    {
                        error: "Choose a provider and date range of at most 366 days, with page size at most 200",
                    },
                    { status: 400, headers },
                );

            return NextResponse.json(
                await readIncomeReceipts(userId, parsed.data),
                { headers },
            );
        }
        const parsed = incomeStateQuerySchema.safeParse(query);
        if (!parsed.success)
            return NextResponse.json(
                { error: "Use page >= 1 and limit between 1 and 200" },
                { status: 400, headers },
            );

        return NextResponse.json(
            await readIncomeState(userId, parsed.data.page, parsed.data.limit),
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
                { error: "Reload the page and try again" },
                { status: 403, headers },
            );
        const parsed = incomeCommandSchema.safeParse(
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
            await executeIncomeCommand(userId, parsed.data),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
