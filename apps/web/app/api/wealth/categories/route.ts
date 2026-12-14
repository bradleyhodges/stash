import { DomainError } from "@repo/database/query";
import {
    readCategorySettings,
    writeCategorySettings,
} from "@repo/database/transactions/category-settings";
import { categoryCommand } from "@repo/shared/transactions/categories";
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

/** Loads only the signed-in owner's category groups, choices and Redbark links. */
export const GET = async (): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        return NextResponse.json(await readCategorySettings(user), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        return failure(error);
    }
};

/** Applies one validated category edit and returns the owner's updated catalogue. */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Require the browser proof before consuming any mutation payload
        if (
            !(await validConfiguredWealthOrigin(request)) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            throw new WealthAccessError("Reload the page and try again", 403);

        const parsed = categoryCommand.safeParse(await readWealthJson(request));
        if (!parsed.success)
            throw new WealthAccessError(
                "Enter a name of up to 100 characters and choose a valid category or group.",
                400,
            );

        return NextResponse.json(
            await writeCategorySettings(user, parsed.data),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error);
    }
};

/** Exposes actionable validation failures without returning database details. */
const failure = (error: unknown): NextResponse => {
    if (error instanceof WealthAccessError || error instanceof DomainError)
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("categories", error);

    return NextResponse.json(
        { error: "Categories are temporarily unavailable. Try again shortly." },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
