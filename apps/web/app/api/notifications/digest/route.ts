import { renderNotification } from "@repo/email/notification";
import { calendarParts, priorMonth } from "@repo/notifications/digest";
import { emailProps } from "@repo/notifications/message";
import {
    configuration,
    NotificationError,
    readDigest,
} from "@repo/notifications/store";
import type { NextRequest } from "next/server";
import { notificationFailure, privateHeaders } from "@/lib/notifications/api";
import { requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const DIGEST_TIME_ZONE = "Australia/Perth";
const MONTH_START_PATTERN = /^20\d\d-(0[1-9]|1[0-2])-01$/;

const PREVIEW_HEADERS = {
    ...privateHeaders,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
    "X-Content-Type-Options": "nosniff",
};

/**
 * Renders a sandboxed preview of the authenticated user's completed monthly digest.
 *
 * @param request - The preview request with an optional month in YYYY-MM-01 form.
 *
 * @returns Private HTML for the digest or a safe settings error response.
 */
export const GET = async (request: NextRequest): Promise<Response> => {
    try {
        const id = await requireWealthUser();

        // Default to the last completed month in the digest calendar
        const latest = priorMonth(
            calendarParts(new Date(), DIGEST_TIME_ZONE).date,
        );
        const month = request.nextUrl.searchParams.get("month") ?? latest;
        if (!MONTH_START_PATTERN.test(month) || month > latest)
            throw new NotificationError("Choose a completed month");

        // Build the preview using the configured link origin and the user's saved data
        const app = await configuration();
        const digest = await readDigest(id, month);
        const props = emailProps(
            {
                ...app.config,
                applicationUrl:
                    app.config.applicationUrl ||
                    process.env.STASH_PUBLIC_ORIGIN ||
                    process.env.NEXTAUTH_URL ||
                    request.nextUrl.origin,
            },
            {
                title: "Your month in focus",
                body: "A little perspective on your wealth and spending.",
                path: "/dashboard",
                digest,
            },
        );
        const rendered = await renderNotification(props);

        return new Response(rendered.html, { headers: PREVIEW_HEADERS });
    } catch (error) {
        return notificationFailure(error);
    }
};
