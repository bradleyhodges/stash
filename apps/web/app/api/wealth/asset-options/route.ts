import { DomainError } from "@repo/database/query";
import { readAssetBudgetOptions } from "@repo/database/wealth/asset-options";
import { toPublicId } from "@repo/shared/records/identifiers";
import { NextResponse } from "next/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the signed-in owner's expense budget choices for linking to an asset.
 *
 * @returns Budget choices with public identifiers or a private error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        return NextResponse.json(
            {
                budgets: (await readAssetBudgetOptions(user)).map((row) => ({
                    ...row,
                    id: toPublicId("budget", row.id),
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

        reportWealthFailure("asset_options", error);

        return NextResponse.json(
            {
                error: "Expense budgets could not be loaded. Existing links have not been changed.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
