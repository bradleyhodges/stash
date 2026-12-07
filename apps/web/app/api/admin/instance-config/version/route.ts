import { getInstanceConfig } from "@repo/database/instance-config";
import { requireAdmin } from "@repo/notifications/store";
import { NextResponse } from "next/server";
import { checkInstanceVersion } from "@/lib/instance-config/version";
import { notificationFailure, privateHeaders } from "@/lib/notifications/api";
import { requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

/** Reads the release status for an administrator using the instance's network policy. */
export const GET = async (): Promise<NextResponse> => {
    try {
        await requireAdmin(await requireWealthUser());
        const config = await getInstanceConfig();

        return NextResponse.json(
            await checkInstanceVersion(config.is_version_check_enabled),
            { headers: privateHeaders },
        );
    } catch (error) {
        return notificationFailure(error);
    }
};
