import "server-only";

import { getInstanceConfig } from "@repo/database/instance-config";
import { syncMetalPrices } from "@repo/database/wealth/metals/jobs";
import { configuredFetch } from "@repo/network";

import { createJobFailureReporter } from "../reporting.js";
import { createGoldApiReader } from "./provider.ts";

/** The existing database runner reserves every paid daily request before provider access. */
export async function runMetals({
    signal,
    runId,
}: {
    signal: AbortSignal;
    runId?: string;
}) {
    signal.throwIfAborted();
    const config = await getInstanceConfig();
    if (!config.is_goldapi_api_enabled || !config.goldapi_api_key.trim())
        return {
            updated: 0,
            failed: 0,
            skipped: 3,
            status: "complete",
            skippedReason: "not_configured",
        };
    signal.throwIfAborted();

    return syncMetalPrices({
        signal,
        readPrice: createGoldApiReader(config.goldapi_api_key, configuredFetch),
        reportFailure: createJobFailureReporter(
            "metal_price_refresh",
            { jobId: "metals", runId },
            [config.goldapi_api_key],
        ),
    });
}
