import { NotificationError, requireAdmin } from "@repo/notifications/store";
import { NextResponse } from "next/server";

import { instanceEnvironment } from "@/lib/instance-config/environment";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET() {
    try {
        await requireAdmin(await requireWealthUser());

        return NextResponse.json(instanceEnvironment(), { headers });
    } catch (error) {
        if (
            error instanceof WealthAccessError ||
            error instanceof NotificationError
        )
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("instance_environment", error);

        return NextResponse.json(
            {
                error: "Server environment information is temporarily unavailable",
            },
            { status: 503, headers },
        );
    }
}
