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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const MAX_BUDGET_COMMAND_BYTES = 1_048_576;

/**
 * Reads an allocation plan for the requested date in the signed-in owner's budget.
 *
 * @param request - The request with an ISO as-of date.
 *
 * @returns The private allocation plan or a date, access or service error.
 */
export const GET = async (request: Request): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // A valid date anchors the plan before the repository starts reading it
        const parsed = z.iso
            .date()
            .safeParse(new URL(request.url).searchParams.get("asOf"));
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose a valid plan date." },
                { status: 400, headers: PRIVATE_HEADERS },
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
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("budget_plan", error);

        return NextResponse.json(
            {
                error: "Your plan could not be loaded. Your information has not changed.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};

/**
 * Validates and saves a budget command for the signed-in owner.
 *
 * @param request - The request with a bounded budget command and CSRF proof.
 *
 * @returns The saved command result in its public representation, or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Reject cross-origin and CSRF failures before consuming the command body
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

        const parsed = budgetPlanCommandSchema.safeParse(
            await readWealthJson(request, MAX_BUDGET_COMMAND_BYTES),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the allocation fields" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Convert model identifiers for persistence and map the result back for the caller
        return NextResponse.json(
            publicBudgetResult(
                parsed.data,
                await writeBudgetPlan(user, privateBudgetCommand(parsed.data)),
            ),
            {
                headers: PRIVATE_HEADERS,
            },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("budget_allocation", error);

        return NextResponse.json(
            {
                error: "Your allocation could not be saved. Retry using the same request.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
