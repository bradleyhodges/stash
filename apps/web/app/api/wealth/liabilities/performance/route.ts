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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Builds portfolio charts from complete loan inputs, independently of the loans table's current page.
 *
 * @returns The owner's history and forecasts with public liability IDs, or a private error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        const owner = await requireWealthUser();

        // Read the portfolio and saved preference concurrently
        const [inputs, preferences] = await Promise.all([
            readLiabilityPerformanceInputs(owner),
            readWealthPreferences(owner),
        ]);

        // Request the benchmark only when the forecast has a loan that can use it
        const rateHistory =
            inputs.loans.length > 0 && preferences.useHistoricalRateScenarios
                ? await loadRateHistory()
                : null;

        const result = buildLiabilityPerformance(inputs, rateHistory);

        return NextResponse.json(
            {
                ...result,
                loans: result.loans.map((loan) => ({
                    ...loan,
                    id: toPublicId("liability", loan.id),
                })),
            },
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("liability_performance", error);

        return NextResponse.json(
            {
                error: "Loan history and forecasts could not be loaded. Try again shortly.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
