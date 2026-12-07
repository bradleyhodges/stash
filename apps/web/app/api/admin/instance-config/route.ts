import {
    InstanceConfigError,
    readInstanceConfig,
    saveInstanceConfig,
} from "@repo/database/instance-config";
import { instanceConfigPatchSchema } from "@repo/database/instance-config/schema";
import { NotificationError, requireAdmin } from "@repo/notifications/store";
import { safeErrorDetails } from "@repo/observability/log-record";
import { applicationLogger } from "@repo/observability/server";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import { readSettingsMutation } from "@/lib/auth/settings-credential-server";
import {
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

/** Reads the current instance configuration for the authenticated settings page. */
export const GET = async (): Promise<NextResponse> => {
    try {
        return NextResponse.json(
            await readInstanceConfig(await requireWealthUser()),
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        return failure(error, "instance_config_read");
    }
};

/**
 * Applies a versioned settings patch or prepares a one-time recipient for a secret update.
 *
 * @param request - The same-origin settings request with the portal CSRF token.
 *
 * @returns The updated public configuration, a recipient or a safe error response.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const actor = await requireWealthUser();

        // Confirm the request came from the configured portal before reading the mutation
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

        // Use one credential boundary for ordinary fields and sealed replacements
        const mutation = await readSettingsMutation(
            request,
            actor,
            csrf,
            "instance-settings",
            requireAdmin,
        );
        if ("recipient" in mutation)
            return NextResponse.json(mutation.recipient, {
                headers: PRIVATE_HEADERS,
            });

        // Validate the decoded patch before persisting a new configuration version
        const parsed = instanceConfigPatchSchema.safeParse(mutation.body);
        if (!parsed.success)
            throw new InstanceConfigError(
                parsed.error.issues[0]?.message ?? "Check the settings",
            );
        await saveInstanceConfig(actor, parsed.data);
        applicationLogger().info("settings.updated", {
            operation: "instance_config",
        });

        return NextResponse.json(await readInstanceConfig(actor), {
            headers: PRIVATE_HEADERS,
        });
    } catch (error) {
        return failure(error, "instance_config_write");
    }
};

/**
 * Reports settings failures while keeping internal details in the administrator log.
 *
 * @param error - The error raised by authentication, validation or persistence.
 * @param operation - The settings operation for structured diagnostics.
 *
 * @returns The public settings error with private cache headers.
 */
const failure = (error: unknown, operation: string): NextResponse => {
    if (
        ((error instanceof InstanceConfigError ||
            error instanceof NotificationError) &&
            error.status < 500) ||
        error instanceof WealthAccessError
    )
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers: PRIVATE_HEADERS },
        );

    applicationLogger().error("settings.failed", {
        ...safeErrorDetails(error),
        operation,
    });

    return NextResponse.json(
        { error: "Instance settings are temporarily unavailable" },
        { status: 503, headers: PRIVATE_HEADERS },
    );
};
