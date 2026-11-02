import { paymentDay } from "@repo/database/calendar/holidays";
import { getInstanceConfig } from "@repo/database/instance-config";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(request: Request) {
    try {
        await requireWealthUser();
        const parsed = z.iso
            .date()
            .min(10)
            .refine((value) => value >= "1970-01-01" && value <= "2079-12-31")
            .safeParse(new URL(request.url).searchParams.get("date"));
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose a date between 1970 and 2079" },
                { status: 400, headers },
            );

        return NextResponse.json(
            { day: paymentDay(parsed.data, await getInstanceConfig()) },
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("payment_day", error);

        return NextResponse.json(
            { error: "Holiday information is temporarily unavailable" },
            { status: 503, headers },
        );
    }
}
