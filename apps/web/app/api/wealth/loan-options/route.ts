import { DomainError } from "@repo/database/query";
import { publicLiability } from "@repo/database/records/wire/wealth";
import { readAssetLoanOptions } from "@repo/database/wealth/asset-options";
import { NextResponse } from "next/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/**
 * Reads the signed-in owner's loan choices for linking to an asset.
 *
 * @returns Loan choices in their public representation or a private error.
 */
export const GET = async (): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        return NextResponse.json(
            { loans: (await readAssetLoanOptions(user)).map(publicLiability) },
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("loan_options", error);

        return NextResponse.json(
            {
                error: "Loan choices could not be loaded. Existing links have been kept.",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
