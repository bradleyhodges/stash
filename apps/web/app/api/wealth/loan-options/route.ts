import { DomainError } from "@repo/database/query";
import { publicLiability } from "@repo/database/records/wire/wealth";
import { readAssetLoanOptions } from "@repo/database/wealth/asset-options";
import { NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET() {
    try {
        const user = await requireWealthUser();

        return NextResponse.json(
            { loans: (await readAssetLoanOptions(user)).map(publicLiability) },
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("loan_options", error);

        return NextResponse.json(
            {
                error: "Loan choices could not be loaded. Existing links have been kept.",
            },
            { status: 503, headers },
        );
    }
}
