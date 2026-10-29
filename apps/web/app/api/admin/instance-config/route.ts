import {
    InstanceConfigError,
    readInstanceConfig,
    saveInstanceConfig,
} from "@repo/database/instance-config";
import { instanceConfigPatchSchema } from "@repo/database/instance-config/schema";
import { applicationLogger } from "@repo/observability/server";
import { type NextRequest, NextResponse } from "next/server";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function failure(error: unknown) {
    if (
        error instanceof InstanceConfigError ||
        error instanceof WealthAccessError
    )
        return NextResponse.json(
            { error: error.message },
            { status: error.status, headers },
        );
    applicationLogger().error("settings.failed", {
        operation: "instance_config",
    });

    return NextResponse.json(
        { error: "Instance settings are temporarily unavailable" },
        { status: 503, headers },
    );
}

export async function GET() {
    try {
        return NextResponse.json(
            await readInstanceConfig(await requireWealthUser()),
            { headers },
        );
    } catch (error) {
        return failure(error);
    }
}

export async function POST(request: NextRequest) {
    try {
        const actor = await requireWealthUser();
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
                { status: 403, headers },
            );
        const parsed = instanceConfigPatchSchema.safeParse(
            await readWealthJson(request),
        );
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
        return failure(error);
    }
}
