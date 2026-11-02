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
export async function GET(request: NextRequest) {
    try {
        const id = await requireWealthUser();
        const latest = priorMonth(
            calendarParts(new Date(), "Australia/Perth").date,
        );
        const month = request.nextUrl.searchParams.get("month") ?? latest;
        if (!/^20\d\d-(0[1-9]|1[0-2])-01$/.test(month) || month > latest)
            throw new NotificationError("Choose a completed month");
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

        return new Response(rendered.html, {
            headers: {
                ...privateHeaders,
                "Content-Type": "text/html; charset=utf-8",
                "Content-Security-Policy":
                    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
                "X-Content-Type-Options": "nosniff",
            },
        });
    } catch (error) {
        return notificationFailure(error);
    }
}
