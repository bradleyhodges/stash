import { InstanceConfigError } from "@repo/database/instance-config/resolve";
import {
    NotificationError,
    readAdminSettings,
    readUserSettings,
    updateAdminSettings,
    updateUserSettings,
} from "@repo/notifications/store";
import { applicationLogger } from "@repo/observability/server";
import { type NextRequest, NextResponse } from "next/server";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

import {
    privateNotificationCommand,
    publicAdminSettings,
    publicNotificationSettings,
} from "./identifiers";
import { adminCommand, notificationCommand } from "./schemas";

export const privateHeaders = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};
export function notificationFailure(error: unknown) {
    if (
        error instanceof NotificationError ||
        error instanceof WealthAccessError ||
        (error instanceof InstanceConfigError &&
            error.status >= 400 &&
            error.status < 500)
    )
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: privateHeaders },
        );
    reportWealthFailure("notifications", error);

    return NextResponse.json(
        { error: "Notification settings are temporarily unavailable" },
        { status: 503, headers: privateHeaders },
    );
}
export function notificationRoute(admin: boolean) {
    return {
        async GET(request: NextRequest) {
            try {
                const id = await requireWealthUser();
                const page = Number(
                    request.nextUrl.searchParams.get("page") ?? 1,
                );
                if (!Number.isInteger(page) || page < 1 || page > 10000)
                    throw new NotificationError("Choose a valid page");

                return NextResponse.json(
                    admin
                        ? publicAdminSettings(await readAdminSettings(id, page))
                        : publicNotificationSettings(
                              await readUserSettings(id),
                          ),
                    { headers: privateHeaders },
                );
            } catch (error) {
                return notificationFailure(error);
            }
        },
        async POST(request: NextRequest) {
            try {
                const id = await requireWealthUser();
                if (
                    !(await validConfiguredWealthOrigin(request)) ||
                    !validWealthCsrf(
                        request.cookies.get(CSRF_COOKIE_NAME)?.value,
                        request.headers.get(PORTAL_CSRF_HEADER),
                    )
                )
                    return NextResponse.json(
                        {
                            error: "Reload this page and try again",
                            code: "csrf_invalid",
                        },
                        { status: 403, headers: privateHeaders },
                    );
                const body = await readWealthJson(request);
                if (admin) {
                    const input = adminCommand.safeParse(body);
                    if (!input.success)
                        throw new NotificationError(
                            input.error.issues[0]?.message ??
                                "Check the settings",
                        );
                    await updateAdminSettings(id, input.data);
                    applicationLogger().info("settings.updated", {
                        operation: input.data.action,
                    });
                } else {
                    const input = notificationCommand.safeParse(body);
                    if (!input.success)
                        throw new NotificationError(
                            input.error.issues[0]?.message ??
                                "Check your notification settings",
                        );
                    await updateUserSettings(
                        id,
                        privateNotificationCommand(input.data),
                    );
                }

                return NextResponse.json(
                    { success: true },
                    { headers: privateHeaders },
                );
            } catch (error) {
                return notificationFailure(error);
            }
        },
    };
}
