import { readBillMatchingRules } from "@repo/database/budget-matching/read";
import { writeBillMatching } from "@repo/database/budget-matching/write";
import { DomainError } from "@repo/database/query";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validWealthCsrf,
    validWealthOrigin,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
function failure(error: unknown) {
    if (error instanceof DomainError || error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("budget_matching");
    return NextResponse.json(
        {
            error: "Bill matching is temporarily unavailable. Retry using the same request.",
        },
        { status: 503, headers },
    );
}
export async function GET() {
    try {
        return NextResponse.json(
            await readBillMatchingRules(await requireWealthUser()),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
export async function POST(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        if (
            !validWealthOrigin(request) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            return NextResponse.json(
                { error: "Reload the page and try again" },
                { status: 403, headers },
            );
        return NextResponse.json(
            await writeBillMatching(user, await readWealthJson(request)),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
