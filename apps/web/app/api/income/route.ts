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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the owner's income state or a bounded page of receipts.
 *
 * @param request - The request selecting the income-state or receipts view.
 *
 * @returns The private view data or a query, access or service error.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        // Validate the receipts view separately because its date range and filters differ from state
        const query = Object.fromEntries(request.nextUrl.searchParams);
        if (query.view === "receipts") {
            const parsed = incomeReceiptQuerySchema.safeParse(query);
            if (!parsed.success)
                return NextResponse.json(
                    {
                        error: "Choose a provider and date range of at most 366 days, with page size at most 200",
                    },
                    { status: 400, headers: PRIVATE_HEADERS },
                );

            return NextResponse.json(
                await readIncomeReceipts(userId, parsed.data),
                { headers: PRIVATE_HEADERS },
            );
        }

        const parsed = incomeStateQuerySchema.safeParse(query);
        if (!parsed.success)
            return NextResponse.json(
                { error: "Use page >= 1 and limit between 1 and 200" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            await readIncomeState(userId, parsed.data.page, parsed.data.limit),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Validates an income command and reports field-level issues before dispatch.
 *
 * @param request - The request with an income command and CSRF proof.
 *
 * @returns The command result or a private error with any applicable field details.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();

        // Reject invalid browser requests before reading the command payload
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

        const parsed = incomeCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success) {
            // Keep nested issue paths so the editor can display precise field errors
            const fieldErrors: Record<string, string[]> = {};
            for (const issue of parsed.error.issues) {
                const field = issue.path.join(".") || "form";
                fieldErrors[field] ??= [];
                fieldErrors[field].push(issue.message);
            }

            return NextResponse.json(
                { error: "Check the highlighted fields", fieldErrors },
                { status: 400, headers: PRIVATE_HEADERS },
            );
        }

        return NextResponse.json(
            await executeIncomeCommand(userId, parsed.data),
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
    if (error instanceof WealthAccessError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("income_request", error);

    return NextResponse.json(
        { error: "Income is temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
