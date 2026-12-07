import { NotificationError, requireAdmin } from "@repo/notifications/store";
import { NextResponse } from "next/server";
import { instanceEnvironment } from "@/lib/instance-config/environment";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/** Returns the allowlisted server paths for the administrator's About panel. */
export const GET = async (): Promise<NextResponse> => {
    try {
        await requireAdmin(await requireWealthUser());

        return NextResponse.json(instanceEnvironment(), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        if (
            error instanceof WealthAccessError ||
            error instanceof NotificationError
        )
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("instance_environment", error);

        return NextResponse.json(
            {
                error: "Server environment information is temporarily unavailable",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
