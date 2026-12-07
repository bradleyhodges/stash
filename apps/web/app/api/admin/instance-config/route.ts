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
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Preserve administrator diagnostics without changing public settings errors. */
const failure = (error: unknown, operation: string) => {
    if (
        ((error instanceof InstanceConfigError ||
            error instanceof NotificationError) &&
            error.status < 500) ||
        error instanceof WealthAccessError
    )
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    applicationLogger().error("settings.failed", {
        ...safeErrorDetails(error),
        operation,
    });

    return NextResponse.json(
        { error: "Instance settings are temporarily unavailable" },
        { status: 503, headers },
    );
};

export async function GET() {
    try {
        return NextResponse.json(
            await readInstanceConfig(await requireWealthUser()),
            { headers },
        );
    } catch (error) {
        return failure(error, "instance_config_read");
    }
}

/** Accept a versioned patch or issue a one-time recipient for a secret-bearing patch. */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const actor = await requireWealthUser();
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
                { status: 403, headers },
            );
        const mutation = await readSettingsMutation(
            request,
            actor,
            csrf,
            "instance-settings",
            requireAdmin,
        );
        if ("recipient" in mutation)
            return NextResponse.json(mutation.recipient, { headers });

        const parsed = instanceConfigPatchSchema.safeParse(mutation.body);
        if (!parsed.success)
            throw new InstanceConfigError(
                parsed.error.issues[0]?.message ?? "Check the settings",
            );
        await saveInstanceConfig(actor, parsed.data);
        applicationLogger().info("settings.updated", {
            operation: "instance_config",
        });

        return NextResponse.json(await readInstanceConfig(actor), { headers });
    } catch (error) {
        return failure(error, "instance_config_write");
    }
};
