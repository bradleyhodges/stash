import { readMarketPrices } from "@repo/database/market/read";
import { NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Shared cached observations require a local session; the core owns all provider access. */
export async function GET() {
    try {
        await requireWealthUser();

        return NextResponse.json(await readMarketPrices(), { headers });
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("market_prices", error);

        return NextResponse.json(
            { error: "Market prices are temporarily unavailable" },
            { status: 503, headers },
        );
    }
}
