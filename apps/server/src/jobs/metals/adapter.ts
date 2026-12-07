import "server-only";

import { getInstanceConfig } from "@repo/database/instance-config";
import { syncMetalPrices } from "@repo/database/wealth/metals/jobs";
import { configuredFetch } from "@repo/network";
import { createJobFailureReporter } from "../reporting.js";
import { createGoldApiReader } from "./provider.ts";

interface MetalRunContext {
    signal: AbortSignal;
    runId?: string;
}

type MetalRunOutcome = Awaited<ReturnType<typeof syncMetalPrices>> & {
    skippedReason?: string;
};

/**
 * Run the reserved daily price refresh for configured metal data.
 *
 * @param context - The scheduler's cancellation signal and diagnostic run identity.
 *
 * @returns Aggregate price results or a skip before reserving provider requests.
 */
export const runMetals = async ({
    signal,
    runId,
}: MetalRunContext): Promise<MetalRunOutcome> => {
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

    // Let the durable runner reserve quota before using the configuration-bound reader
    return syncMetalPrices({
        signal,
        readPrice: createGoldApiReader(config.goldapi_api_key, configuredFetch),
        reportFailure: createJobFailureReporter(
            "metal_price_refresh",
            { jobId: "metals", runId },
            [config.goldapi_api_key],
        ),
    });
};
