import { DomainError } from "@repo/database/query";
import { readLiabilityPerformanceInputs } from "@repo/database/wealth/liability-performance-read";
import { readWealthPreferences } from "@repo/database/wealth/preferences";
import { toPublicId } from "@repo/shared/records/identifiers";
import { NextResponse } from "next/server";

import { buildLiabilityPerformance } from "@/lib/wealth/liability-performance";
import { loadRateHistory } from "@/lib/wealth/rate-history-server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Portfolio charts use complete inputs, independently of the loans table's current page. */
export const GET = async (): Promise<NextResponse> => {
    try {
        const owner = await requireWealthUser();
        const [inputs, rateHistory] = await Promise.all([
            readLiabilityPerformanceInputs(owner),
            readWealthPreferences(owner).then((preferences) =>
                preferences.useHistoricalRateScenarios
                    ? loadRateHistory()
                    : null,
            ),
        ]);
        const result = buildLiabilityPerformance(inputs, rateHistory);

        return NextResponse.json(
            {
                ...result,
                loans: result.loans.map((loan) => ({
                    ...loan,
                    id: toPublicId("liability", loan.id),
                })),
            },
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("liability_performance", error);

        return NextResponse.json(
            {
                error: "Loan history and forecasts could not be loaded. Try again shortly.",
            },
            { status: 503, headers },
        );
    }
};
