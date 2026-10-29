import { readMetalPrices } from "@repo/database/wealth/metals/read";
import { NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET() {
    try {
        await requireWealthUser();

        return NextResponse.json(await readMetalPrices(), { headers });
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("metal_prices", error);

        return NextResponse.json(
            { error: "Metal prices are temporarily unavailable" },
            { status: 503, headers },
        );
    }
}
