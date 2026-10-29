import { readBudgetPlan } from "@repo/database/budget/read";
import { writeBudgetPlan } from "@repo/database/budget/write";
import { DomainError } from "@repo/database/query";
import {
    privateBudgetCommand,
    publicAllocationPlan,
    publicBudgetResult,
} from "@repo/database/records/wire/budget";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import { budgetPlanCommandSchema } from "@/lib/wealth/budget-schemas";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: Request) {
    try {
        const user = await requireWealthUser();
        const parsed = z.iso
            .date()
            .safeParse(new URL(request.url).searchParams.get("asOf"));
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose a valid plan date." },
                { status: 400, headers },
            );

        return NextResponse.json(
            publicAllocationPlan(
                await readBudgetPlan(
                    user,
                    parsed.data,
                    undefined,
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
        reportWealthFailure("budget_plan", error);

        return NextResponse.json(
            {
                error: "Your plan could not be loaded. Your information has not changed.",
            },
            { status: 503, headers },
        );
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
        const parsed = budgetPlanCommandSchema.safeParse(
            await readWealthJson(request, 1_048_576),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the allocation fields" },
                { status: 400, headers },
            );

        return NextResponse.json(
            publicBudgetResult(
                parsed.data,
                await writeBudgetPlan(user, privateBudgetCommand(parsed.data)),
            ),
            {
                headers,
            },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("budget_allocation", error);

        return NextResponse.json(
            {
                error: "Your allocation could not be saved. Retry using the same request.",
            },
            { status: 503, headers },
        );
    }
}
