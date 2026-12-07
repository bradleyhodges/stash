import { readPayees } from "@repo/database/payees/read";
import {
    privatePayeeCommand,
    publicPayeeCommandSchema,
    publicPayeeList,
} from "@repo/database/payees/wire";
import { writePayee } from "@repo/database/payees/write";
import { DomainError } from "@repo/database/query";
import { payeeListSchema } from "@repo/shared/payees/schemas";
import { toPublicId } from "@repo/shared/records/identifiers";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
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
 * Reads a filtered page of the signed-in owner's payees.
 *
 * @param request - The request carrying the search, status and pagination filters.
 *
 * @returns A payee page with public identifiers or a private error.
 */
export const GET = async (request: Request): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        const parsed = payeeListSchema.safeParse(
            Object.fromEntries(new URL(request.url).searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the search and page number" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            publicPayeeList(await readPayees(user, parsed.data)),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/**
 * Executes a payee command after validating its fields and the request origin.
 *
 * @param request - The request carrying the payee command and CSRF proof.
 *
 * @returns The public identifier of the affected payee, or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Only consume payee mutations from a browser request with valid origin and CSRF proof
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

        const parsed = publicPayeeCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                {
                    error: "Enter a payee name between 1 and 160 characters and choose an available payee",
                },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // The repository receives storage identifiers while the client gets a public payee ID
        const result = await writePayee(user, privatePayeeCommand(parsed.data));

        return NextResponse.json(
            { success: true, id: toPublicId("payee", result.id) },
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
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("payees", error);

    return NextResponse.json(
        {
            error: "Your payees are temporarily unavailable. Try again shortly.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
