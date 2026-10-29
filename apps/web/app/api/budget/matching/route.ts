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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
function failure(error: unknown) {
    if (error instanceof DomainError || error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("budget_matching", error);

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
            publicMatchingState(
                await readBillMatchingRules(await requireWealthUser()),
            ),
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
        const parsed = billMatchingCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            throw new DomainError("Check the bill matching conditions", 400);

        return NextResponse.json(
            publicMatchingResult(
                await writeBillMatching(
                    user,
                    privateMatchingCommand(parsed.data),
                ),
            ),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
