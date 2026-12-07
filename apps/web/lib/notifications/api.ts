import { InstanceConfigError } from "@repo/database/instance-config/resolve";
import {
    NotificationError,
    readAdminSettings,
    readUserSettings,
    requireAdmin,
    updateAdminSettings,
    updateUserSettings,
} from "@repo/notifications/store";
import { applicationLogger } from "@repo/observability/server";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import { readSettingsMutation } from "@/lib/auth/settings-credential-server";
import {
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

export { PRIVATE_HEADERS as privateHeaders };

const MAX_SETTINGS_PAGE = 10_000;

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

interface NotificationRouteHandlers {
    GET: (request: NextRequest) => Promise<NextResponse>;
    POST: (request: NextRequest) => Promise<NextResponse>;
}

/**
 * Creates the notification settings handlers for the selected application scope.
 *
 * @param admin - Whether to use the administrator settings and command contracts.
 *
 * @returns Handlers for reading settings and applying a versioned command.
 */
export const notificationRoute = (
    admin: boolean,
): NotificationRouteHandlers => {
    /**
     * Reads the settings view for this route and projects its public identifiers.
     *
     * @param request - The browser request with optional pagination.
     *
     * @returns The selected settings view or a private error response.
     */
    const readSettings = async (
        request: NextRequest,
    ): Promise<NextResponse> => {
        try {
            const id = await requireWealthUser();

            // Bound pagination before querying either settings view
            const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
            if (!Number.isInteger(page) || page < 1 || page > MAX_SETTINGS_PAGE)
                throw new NotificationError("Choose a valid page");

            return NextResponse.json(
                admin
                    ? publicAdminSettings(await readAdminSettings(id, page))
                    : publicNotificationSettings(await readUserSettings(id)),
                { headers: PRIVATE_HEADERS },
            );
        } catch (error) {
            return notificationFailure(error);
        }
    };

    /**
     * Handles a versioned settings command or issues a recipient for a protected update.
     *
     * @param request - The browser's same-origin mutation request.
     *
     * @returns The command result, a credential recipient or a private error response.
     */
    const submitSettings = async (
        request: NextRequest,
    ): Promise<NextResponse> => {
        try {
            const id = await requireWealthUser();

            // Require a same-origin portal request before reading the submitted command
            const csrf = request.cookies.get(CSRF_COOKIE_NAME)?.value;
            if (
                !csrf ||
                !(await validConfiguredWealthOrigin(request)) ||
                !validWealthCsrf(csrf, request.headers.get(PORTAL_CSRF_HEADER))
            )
                return NextResponse.json(
                    {
                        error: "Reload this page and try again",
                        code: "csrf_invalid",
                    },
                    { status: 403, headers: PRIVATE_HEADERS },
                );

            // Keep administrator recipients scoped to the administrator command boundary
            const mutation = await readSettingsMutation(
                request,
                id,
                csrf,
                admin ? "admin-notification-settings" : "notification-settings",
                admin ? requireAdmin : undefined,
            );
            if ("recipient" in mutation)
                return NextResponse.json(mutation.recipient, {
                    headers: PRIVATE_HEADERS,
                });

            // Validate the command against the scope selected by this route
            if (admin) {
                const input = adminCommand.safeParse(mutation.body);
                if (!input.success)
                    throw new NotificationError(
                        input.error.issues[0]?.message ?? "Check the settings",
                    );
                await updateAdminSettings(id, input.data);
                applicationLogger().info("settings.updated", {
                    operation: input.data.action,
                });
            } else {
                const input = notificationCommand.safeParse(mutation.body);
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
                { headers: PRIVATE_HEADERS },
            );
        } catch (error) {
            return notificationFailure(error);
        }
    };

    return { GET: readSettings, POST: submitSettings };
};

/**
 * Preserves safe status and validation feedback while reporting unexpected failures.
 *
 * @param error - The authentication, validation or storage error to report.
 *
 * @returns A private JSON error response for the settings client.
 */
export const notificationFailure = (error: unknown): NextResponse => {
    if (
        error instanceof NotificationError ||
        error instanceof WealthAccessError ||
        (error instanceof InstanceConfigError &&
            error.status >= 400 &&
            error.status < 500)
    )
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    reportWealthFailure("notifications", error);

    return NextResponse.json(
        { error: "Notification settings are temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
