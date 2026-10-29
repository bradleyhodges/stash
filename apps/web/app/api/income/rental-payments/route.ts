import { readRentalPaymentStatuses } from "@repo/database/income/rental-payment-read";
import {
    fromPublicId,
    publicIdSchema,
    toPublicId,
} from "@repo/database/records/identifiers";
import { publicIncomeSource } from "@repo/database/records/wire/income";
import { preference } from "@repo/notifications/store";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const querySchema = z.strictObject({
    ids: z
        .string()
        .transform((value) => value.split(","))
        .pipe(z.array(publicIdSchema("rental")).min(1).max(100)),
});

/** One bounded read for visible agreements; client identifiers never substitute for ownership. */
export async function GET(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        const query = querySchema.safeParse(
            Object.fromEntries(request.nextUrl.searchParams),
        );
        if (!query.success)
            return NextResponse.json(
                { error: "Choose up to 100 rental agreements" },
                { status: 400, headers },
            );
        const signal = AbortSignal.any([
            request.signal,
            AbortSignal.timeout(20_000),
        ]);
        const settings = await preference(user, signal);
        const statuses = await readRentalPaymentStatuses(user, {
            rentalIds: query.data.ids.map((id) => fromPublicId("rental", id)),
            timezone: settings.config.timezone,
            signal,
        });

        return NextResponse.json(
            {
                timezone: settings.config.timezone,
                statuses: statuses.map((status) => ({
                    ...status,
                    rentalId: toPublicId("rental", status.rentalId),
                    payments: status.payments.map((payment) => ({
                        ...payment,
                        source: publicIncomeSource(payment.source),
                    })),
                })),
            },
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("rental_payment_status", error);

        return NextResponse.json(
            {
                error: "Rent payment status is temporarily unavailable. Try again shortly.",
            },
            { status: 503, headers },
        );
    }
}
