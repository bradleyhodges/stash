import { toPublicId } from "@repo/database/records/identifiers";
import { readLiabilityPerformanceInputs } from "@repo/database/wealth/liability-performance-read";
import { NextResponse } from "next/server";
import { buildLiabilityPerformance } from "@/lib/wealth/liability-performance";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Portfolio charts use complete inputs, independently of the loans table's current page. */
export async function GET() {
    try {
        const owner = await requireWealthUser();
        const inputs = await readLiabilityPerformanceInputs(owner);
        const result = buildLiabilityPerformance(inputs);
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
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("liability_performance");
        return NextResponse.json(
            {
                error: "Loan history and forecasts could not be loaded. Try again shortly.",
            },
            { status: 503, headers },
        );
    }
}
