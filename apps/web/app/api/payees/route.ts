import { readPayees } from "@repo/database/payees/read";
import { payeeListSchema } from "@repo/database/payees/schemas";
import {
    privatePayeeCommand,
    publicPayeeCommandSchema,
    publicPayeeList,
} from "@repo/database/payees/wire";
import { writePayee } from "@repo/database/payees/write";
import { DomainError } from "@repo/database/query";
import { toPublicId } from "@repo/database/records/identifiers";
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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
function failure(error: unknown) {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    reportWealthFailure("payees", error);

    return NextResponse.json(
        {
            error: "Your payees are temporarily unavailable. Try again shortly.",
        },
        { status: 503, headers },
    );
}
export async function GET(request: Request) {
    try {
        const user = await requireWealthUser();
        const parsed = payeeListSchema.safeParse(
            Object.fromEntries(new URL(request.url).searchParams),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Check the search and page number" },
                { status: 400, headers },
            );

        return NextResponse.json(
            publicPayeeList(await readPayees(user, parsed.data)),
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
        const parsed = publicPayeeCommandSchema.safeParse(
            await readWealthJson(request),
        );
        if (!parsed.success)
            return NextResponse.json(
                {
                    error: "Enter a payee name between 1 and 160 characters and choose an available payee",
                },
                { status: 400, headers },
            );
        const result = await writePayee(user, privatePayeeCommand(parsed.data));

        return NextResponse.json(
            { success: true, id: toPublicId("payee", result.id) },
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}
