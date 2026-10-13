import "server-only";
import { syncMetalPrices } from "@repo/database/wealth/metals/jobs";
import { captureSentryException } from "@repo/observability/error";
import { handleMetalsRequest } from "./_lib/handler.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Refresh shared prices once per day; the database reserves each paid request before it runs. */
export function GET(request: Request) {
    return handleMetalsRequest(request, {
        secret: process.env.CRON_SECRET,
        apiKey: process.env.GOLDAPI_API_KEY,
        syncPrices: syncMetalPrices,
        report() {
            captureSentryException(
                new Error("Precious metal price sync failed"),
                {
                    tags: { feature: "wealth.metal-prices" },
                },
            );
        },
    });
}
