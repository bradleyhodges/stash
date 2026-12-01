import { getInstanceConfig } from "@repo/database/instance-config";
import { secretConfigKeys } from "@repo/database/instance-config/schema";
import { NotificationError, requireAdmin } from "@repo/notifications/store";
import {
    InvalidLogCursor,
    readApplicationLogs,
} from "@repo/observability/log-reader";
import { safeErrorDetails } from "@repo/observability/log-record";
import { applicationLogger } from "@repo/observability/server";
import { type NextRequest, NextResponse } from "next/server";

import { WealthAccessError } from "@/lib/wealth/security";
import { requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};

/** Short tail requests revalidate the current role before every bounded file read. */
export async function GET(request: NextRequest) {
    try {
        const userId = await requireWealthUser();
        await requireAdmin(userId);
        if (request.headers.get("sec-fetch-site") === "cross-site")
            return NextResponse.json(
                { error: "Open logs from application settings" },
                { status: 403, headers },
            );
        if (
            [...request.nextUrl.searchParams.keys()].some(
                (key) => key !== "cursor",
            ) ||
            request.nextUrl.searchParams.getAll("cursor").length > 1
        )
            throw new InvalidLogCursor();
        // Logs remain available during a settings read failure. Environment redaction still applies.
        const credentials = await getInstanceConfig().then(
            (config) =>
                secretConfigKeys.map((key) => config[key]).filter(Boolean),
            () => [],
        );
        const page = await readApplicationLogs(
            request.nextUrl.searchParams.get("cursor"),
            request.signal,
            undefined,
            credentials,
        );
        if (!applicationLogger().fileAvailable()) page.state = "unavailable";

        return NextResponse.json(page, { headers });
    } catch (error) {
        if (
            error instanceof NotificationError ||
            error instanceof WealthAccessError
        )
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        if (error instanceof InvalidLogCursor)
            return NextResponse.json(
                { error: "Reload logs to start a new session" },
                { status: 400, headers },
            );
        if (request.signal.aborted)
            return new NextResponse(null, { status: 499, headers });

        applicationLogger().error("logs.unavailable", {
            ...safeErrorDetails(error),
            operation: "read_logs",
        });

        return NextResponse.json(
            { error: "Application logs are temporarily unavailable" },
            { status: 503, headers },
        );
    }
}
