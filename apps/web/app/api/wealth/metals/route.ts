import { readMetalPrices } from "@repo/database/wealth/metals/read";
import { NextResponse } from "next/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

/**
 * Serves cached metal prices for the selected currency without fetching provider data.
 *
 * @param request - The request with an optional three-letter currency code.
 *
 * @returns Cached prices or a private error.
 */
export const GET = async (request: Request): Promise<NextResponse> => {
    try {
        await requireWealthUser();

        const currency = new URL(request.url).searchParams.get("currency");
        if (currency !== null && !CURRENCY_CODE_PATTERN.test(currency))
            return NextResponse.json(
                { error: "Choose a three-letter currency code" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(await readMetalPrices(currency ?? undefined), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("metal_prices", error);

        return NextResponse.json(
            { error: "Metal prices are temporarily unavailable" },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
