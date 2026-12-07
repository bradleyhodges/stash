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

const LOG_HEADERS = {
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};

/**
 * Reads one bounded page of application logs after revalidating the administrator's role.
 *
 * @param request - The log viewer request with an optional read cursor.
 *
 * @returns Redacted log entries, availability and a cursor for the next request.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const userId = await requireWealthUser();
        await requireAdmin(userId);

        if (request.headers.get("sec-fetch-site") === "cross-site")
            return NextResponse.json(
                { error: "Open logs from application settings" },
                { status: 403, headers: LOG_HEADERS },
            );

        // Accept only one cursor and reject query parameters the viewer does not use
        const params = request.nextUrl.searchParams;
        if (
            [...params.keys()].some((key) => key !== "cursor") ||
            params.getAll("cursor").length > 1
        )
            throw new InvalidLogCursor();

        // Keep environment-based redaction available if instance settings cannot be read
        const credentials = await getInstanceConfig().then(
            (config) =>
                secretConfigKeys.map((key) => config[key]).filter(Boolean),
            () => [],
        );
        const page = await readApplicationLogs(
            params.get("cursor"),
            request.signal,
            undefined,
            credentials,
        );
        if (!applicationLogger().fileAvailable()) page.state = "unavailable";

        return NextResponse.json(page, { headers: LOG_HEADERS });
    } catch (error) {
        if (
            error instanceof NotificationError ||
            error instanceof WealthAccessError
        )
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: LOG_HEADERS },
            );
        if (error instanceof InvalidLogCursor)
            return NextResponse.json(
                { error: "Reload logs to start a new session" },
                { status: 400, headers: LOG_HEADERS },
            );
        if (request.signal.aborted)
            return new NextResponse(null, {
                status: 499,
                headers: LOG_HEADERS,
            });

        applicationLogger().error("logs.unavailable", {
            ...safeErrorDetails(error),
            operation: "read_logs",
        });

        return NextResponse.json(
            { error: "Application logs are temporarily unavailable" },
            { status: 503, headers: LOG_HEADERS },
        );
    }
};
