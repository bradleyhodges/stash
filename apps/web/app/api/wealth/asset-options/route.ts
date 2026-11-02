import { DomainError } from "@repo/database/query";
import { toPublicId } from "@repo/database/records/identifiers";
import { readAssetBudgetOptions } from "@repo/database/wealth/asset-options";
import { NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET() {
    try {
        const user = await requireWealthUser();

        return NextResponse.json(
            {
                budgets: (await readAssetBudgetOptions(user)).map((row) => ({
                    ...row,
                    id: toPublicId("budget", row.id),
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
        reportWealthFailure("asset_options", error);

        return NextResponse.json(
            {
                error: "Expense budgets could not be loaded. Existing links have not been changed.",
            },
            { status: 503, headers },
        );
    }
}
