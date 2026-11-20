import "server-only";

import {
    assertRateHistoryRefresh,
    bundledRateHistory,
    parseRbaRateHistory,
    type RateHistoryData,
    RBA_RATE_HISTORY_URL,
    readRateHistoryCsv,
} from "@repo/database/wealth/rate-history";
import { configuredFetch } from "@repo/network";
import { captureSentryException } from "@repo/observability/error";
import { safeErrorDetails } from "@repo/observability/log-record";
import { applicationLogger } from "@repo/observability/server";

export interface LoadedRateHistory {
    data: RateHistoryData;
    source: "live" | "bundled";
}

/** Daily cached public benchmark; publication and observation dates describe its actual freshness. */
export async function loadRateHistory(): Promise<LoadedRateHistory> {
    try {
        const signal = AbortSignal.timeout(3000);
        const response = await configuredFetch(RBA_RATE_HISTORY_URL, {
            next: { revalidate: 86_400 },
            signal,
            redirect: "error",
            headers: { Accept: "text/csv" },
        });
        const data = parseRbaRateHistory(
            await readRateHistoryCsv(response, signal),
            new Date().toISOString(),
        );
        assertRateHistoryRefresh(bundledRateHistory, data);

        return { data, source: "live" };
    } catch (error) {
        applicationLogger().warn("wealth.failed", {
            ...safeErrorDetails(error),
            operation: "load_rate_history",
            context: {
                source: "RBA",
                fallback: "bundled",
                action: "Bundled history is being used because the live benchmark could not be refreshed.",
            },
        });
        captureSentryException(error, {
            level: "warning",
            tags: { feature: "wealth", operation: "load_rate_history" },
        });

        return { data: bundledRateHistory, source: "bundled" };
    }
}
