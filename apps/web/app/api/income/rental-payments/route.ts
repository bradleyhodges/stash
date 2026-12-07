import { readRentalPaymentStatuses } from "@repo/database/income/rental-payment-read";
import { publicIncomeSource } from "@repo/database/records/wire/income";
import { preference } from "@repo/notifications/store";
import {
    fromPublicId,
    publicIdSchema,
    toPublicId,
} from "@repo/shared/records/identifiers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const RENTAL_PAYMENT_READ_TIMEOUT_MS = 20_000;

const querySchema = z.strictObject({
    ids: z
        .string()
        .transform((value) => value.split(","))
        .pipe(z.array(publicIdSchema("rental")).min(1).max(100)),
});

/**
 * Reads payment status for a bounded list of the user's rental agreements.
 *
 * @param request - The request with public rental IDs and a cancellation signal.
 *
 * @returns Private payment statuses and the owner's configured time zone.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        const query = querySchema.safeParse(
            Object.fromEntries(request.nextUrl.searchParams),
        );
        if (!query.success)
            return NextResponse.json(
                { error: "Choose up to 100 rental agreements" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Read settings and payment statuses within the same request deadline
        const signal = AbortSignal.any([
            request.signal,
            AbortSignal.timeout(RENTAL_PAYMENT_READ_TIMEOUT_MS),
        ]);
        const settings = await preference(user, signal);
        const statuses = await readRentalPaymentStatuses(user, {
            rentalIds: query.data.ids.map((id) => fromPublicId("rental", id)),
            timezone: settings.config.timezone,
            signal,
        });

        // Return public rental and payment-source identifiers to the client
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
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("rental_payment_status", error);

        return NextResponse.json(
            {
                error: "Rent payment status is temporarily unavailable. Try again shortly.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
