import { readMarketPrices } from "@repo/database/market/read";
import { NextResponse } from "next/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Serves shared cached market observations after checking for a local session.
 *
 * @returns Cached prices or a private error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        await requireWealthUser();

        return NextResponse.json(await readMarketPrices(), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("market_prices", error);

        return NextResponse.json(
            { error: "Market prices are temporarily unavailable" },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
