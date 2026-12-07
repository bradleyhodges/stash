import { paymentDay } from "@repo/database/calendar/holidays";
import { getInstanceConfig } from "@repo/database/instance-config";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const EARLIEST_PAYMENT_DATE = "1970-01-01";
const LATEST_PAYMENT_DATE = "2079-12-31";

const paymentDateSchema = z.iso
    .date()
    .min(10)
    .refine(
        (value) =>
            value >= EARLIEST_PAYMENT_DATE && value <= LATEST_PAYMENT_DATE,
    );

/**
 * Resolves the payment day using the instance's configured holiday rules.
 *
 * @param request - The request with a date within the supported holiday calendar range.
 *
 * @returns The adjusted payment day or a private error.
 */
export const GET = async (request: Request): Promise<NextResponse> => {
    try {
        await requireWealthUser();

        // Bound the date before reading the instance's holiday configuration
        const parsed = paymentDateSchema.safeParse(
            new URL(request.url).searchParams.get("date"),
        );
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose a date between 1970 and 2079" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        return NextResponse.json(
            { day: paymentDay(parsed.data, await getInstanceConfig()) },
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("payment_day", error);

        return NextResponse.json(
            { error: "Holiday information is temporarily unavailable" },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
