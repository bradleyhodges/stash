import { readMetalPrices } from "@repo/database/wealth/metals/read";
import { NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Serve authenticated cached prices for a saved asset without requesting new provider data. */
export const GET = async (request: Request) => {
    try {
        await requireWealthUser();
        const currency = new URL(request.url).searchParams.get("currency");
        if (currency !== null && !/^[A-Z]{3}$/.test(currency))
            return NextResponse.json(
                { error: "Choose a three-letter currency code" },
                { status: 400, headers },
            );

        return NextResponse.json(await readMetalPrices(currency ?? undefined), {
            headers,
        });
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
};
