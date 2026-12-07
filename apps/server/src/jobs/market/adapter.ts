import "server-only";

import type { saveMarketObservation } from "@repo/database/market/store";
import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";
import { reportCoreFailure } from "../../logging.js";
import type {
    FxResponse,
    QuoteResponse,
} from "../../services/pro/contracts.js";
import { ProError } from "../../services/pro/errors.js";

const FX_HISTORY_MS = 30 * 86_400_000;
const DEFAULT_PROVIDER_RETRY_MS = 30_000;
const MAX_PROVIDER_RETRY_MS = 86_400_000;
const MAX_DATE_MS = 8_640_000_000_000_000;
const CRYPTO_SYMBOLS = ["BTC", "ETH"] as const;
const METAL_SYMBOLS = ["XAU", "XAG", "XPT", "XPD"] as const;

interface Status {
    features: readonly string[];
}
interface MarketClient {
    getStatus(): Promise<Status>;
    fx(from: string, to: string, signal?: AbortSignal): Promise<FxResponse>;
    crypto(symbol: "BTC" | "ETH", signal?: AbortSignal): Promise<QuoteResponse>;
    metal(
        symbol: "XAU" | "XAG" | "XPT" | "XPD",
        signal?: AbortSignal,
    ): Promise<QuoteResponse>;
}
interface Context {
    signal: AbortSignal;
    runId?: string;
}
type Result = Record<string, unknown>;
interface Options {
    env?: Record<string, string | undefined>;
    now?: () => Date;
    save?: typeof saveMarketObservation;
    manualMetals?: (context: Context) => Promise<Result>;
    report?: (details: LogDetails) => void;
}
interface MarketRunners {
    metals(context: Context): Promise<Result>;
    market(context: Context): Promise<Result>;
}

/**
 * Select Pro market data when the feature is present and there is no manual override.
 *
 * @param kind - The asset category whose provider would be selected.
 * @param status - The confirmed Pro feature status.
 * @param env - The instance environment, including explicit false and empty overrides.
 *
 * @returns Whether the category can use the Pro provider.
 */
export const shouldUseProMarket = (
    kind: "metal" | "crypto",
    status: Status,
    env: Record<string, string | undefined>,
): boolean => {
    const provider = kind === "metal" ? "GOLDAPI" : "COINMARKETCAP";

    return (
        status.features.includes("market_data") &&
        env[`STASH_IS_${provider}_API_ENABLED`] === undefined &&
        env[`STASH_${provider}_API_KEY`] === undefined
    );
};

/**
 * Create the Pro market refresh and its manual metals selection path.
 *
 * @param pro - The core Pro client that owns provider credentials.
 * @param options - Optional clock, persistence, manual runner and diagnostic overrides.
 *
 * @returns The scheduler runners that save shared market observations.
 *
 * @remarks Scheduled and administrator runs share the same provider backoff.
 */
export const createMarketRunners = (
    pro: MarketClient,
    options: Options = {},
): MarketRunners => {
    const env = options.env ?? process.env;
    const now = options.now ?? (() => new Date());
    const save =
        options.save ??
        (async (...args) =>
            (await import("@repo/database/market/store")).saveMarketObservation(
                ...args,
            ));
    let retryAt = 0;
    const report =
        options.report ??
        ((details: LogDetails) =>
            reportCoreFailure(
                "jobs.failed",
                "market_refresh",
                undefined,
                details,
            ));

    return {
        metals: async (context: Context): Promise<Result> => {
            context.signal.throwIfAborted();
            const status = await pro.getStatus();
            context.signal.throwIfAborted();
            if (shouldUseProMarket("metal", status, env))
                return { skippedReason: "pro_provider", skipped: 3 };

            return options.manualMetals
                ? options.manualMetals(context)
                : (await import("../metals/adapter.js")).runMetals(context);
        },
        market: async ({ signal, runId }: Context): Promise<Result> => {
            signal.throwIfAborted();
            const status = await pro.getStatus();
            signal.throwIfAborted();
            if (!status.features.includes("market_data"))
                return { skippedReason: "not_configured" };

            // Always plan FX and add quotes only for categories assigned to Pro
            const date = now();
            const from = new Date(date.getTime() - FX_HISTORY_MS)
                .toISOString()
                .slice(0, 10);
            const to = date.toISOString().slice(0, 10);
            const settings = {
                metals: shouldUseProMarket("metal", status, env),
                crypto: shouldUseProMarket("crypto", status, env),
                signal,
                now: date,
            };
            const reads: {
                asset: string;
                read: () => Promise<FxResponse | QuoteResponse>;
            }[] = [{ asset: "FX", read: () => pro.fx(from, to, signal) }];
            if (settings.crypto)
                for (const symbol of CRYPTO_SYMBOLS)
                    reads.push({
                        asset: symbol,
                        read: () => pro.crypto(symbol, signal),
                    });
            if (settings.metals)
                for (const symbol of METAL_SYMBOLS)
                    reads.push({
                        asset: symbol,
                        read: () => pro.metal(symbol, signal),
                    });

            let updated = 0;
            let failed = 0;
            let deferred = 0;

            // Run at most seven provider reads without falling back to a paid manual provider
            for (const { asset, read } of reads) {
                signal.throwIfAborted();

                // Defer remaining reads while the shared provider backoff is active
                if (retryAt > now().getTime()) {
                    deferred = reads.length - updated - failed;
                    break;
                }

                let stage = "fetch";
                try {
                    const observation = await read();
                    signal.throwIfAborted();
                    stage = "save";
                    await save(observation, settings);
                    updated++;
                } catch (error) {
                    signal.throwIfAborted();
                    failed++;

                    if (error instanceof ProError && error.retryable) {
                        // Bound the deadline so a malformed delay cannot replace the original failure
                        const delay = error.retryAfterMs;
                        const safeDelay =
                            Number.isSafeInteger(delay) &&
                            delay > 0 &&
                            delay <= MAX_PROVIDER_RETRY_MS
                                ? delay
                                : DEFAULT_PROVIDER_RETRY_MS;
                        const failedAt = now().getTime();
                        retryAt = Math.min(
                            (Number.isFinite(failedAt)
                                ? failedAt
                                : date.getTime()) + safeDelay,
                            MAX_DATE_MS,
                        );
                    }
                    report({
                        ...safeErrorDetails(error),
                        operation: "market_refresh",
                        context: {
                            jobId: "market",
                            runId,
                            asset,
                            stage,
                            ...(error instanceof ProError
                                ? {
                                      retryable: error.retryable,
                                      upstream: error.diagnostics,
                                      ...(error.retryable
                                          ? {
                                                retryAt: new Date(
                                                    retryAt,
                                                ).toISOString(),
                                            }
                                          : {}),
                                  }
                                : {}),
                            action: "The previous saved observation remains available; a later run will refresh it.",
                        },
                    });
                }
            }

            return {
                updated,
                failed,
                ...(deferred ? { deferred } : {}),
                status: failed ? "partial" : deferred ? "deferred" : "complete",
            };
        },
    };
};
