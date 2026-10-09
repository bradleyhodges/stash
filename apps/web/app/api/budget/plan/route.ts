import { readBudgetPlan } from "@repo/database/budget/read";
import { DomainError } from "@repo/database/query";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: Request) {
    try {
        const user = await requireWealthUser();
        const parsed = z.iso
            .date()
            .safeParse(new URL(request.url).searchParams.get("asOf"));
        if (!parsed.success)
            return NextResponse.json(
                { error: "Choose a valid plan date." },
                { status: 400, headers },
            );
        return NextResponse.json(
            await readBudgetPlan(user, parsed.data, undefined, request.signal),
            { headers },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("budget_plan");
        return NextResponse.json(
            {
                error: "Your plan could not be loaded. Your information has not changed.",
            },
            { status: 503, headers },
        );
    }
}
