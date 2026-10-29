import "server-only";

import type { saveMarketObservation } from "@repo/database/market/store";

import type {
    FxResponse,
    QuoteResponse,
} from "../../services/pro/contracts.js";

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
}
type Result = Record<string, unknown>;
interface Options {
    env?: Record<string, string | undefined>;
    now?: () => Date;
    save?: typeof saveMarketObservation;
    manualMetals?: (context: Context) => Promise<Result>;
}

/** Explicit manual-provider overrides, including false and empty keys, take precedence. */
export function useProMarket(
    kind: "metal" | "crypto",
    status: Status,
    env: Record<string, string | undefined>,
): boolean {
    const provider = kind === "metal" ? "GOLDAPI" : "COINMARKETCAP";

    return (
        status.features.includes("market_data") &&
        env[`STASH_IS_${provider}_API_ENABLED`] === undefined &&
        env[`STASH_${provider}_API_KEY`] === undefined
    );
}

/** The core alone owns credentials. Browser readers consume committed, shared observations. */
export function createMarketRunners(pro: MarketClient, options: Options = {}) {
    const env = options.env ?? process.env;
    const now = options.now ?? (() => new Date());
    const save =
        options.save ??
        (async (...args) =>
            (await import("@repo/database/market/store")).saveMarketObservation(
                ...args,
            ));

    return {
        async metals(context: Context): Promise<Result> {
            context.signal.throwIfAborted();
            if (useProMarket("metal", await pro.getStatus(), env))
                return { skippedReason: "pro_provider", skipped: 3 };

            return options.manualMetals
                ? options.manualMetals(context)
                : (await import("../metals/adapter.js")).runMetals(context);
        },
        async market({ signal }: Context): Promise<Result> {
            signal.throwIfAborted();
            const status = await pro.getStatus();
            if (!status.features.includes("market_data"))
                return { skippedReason: "not_configured" };
            const date = now();
            const from = new Date(date.getTime() - 30 * 86_400_000)
                .toISOString()
                .slice(0, 10);
            const to = date.toISOString().slice(0, 10);
            const settings = {
                metals: useProMarket("metal", status, env),
                crypto: useProMarket("crypto", status, env),
                signal,
                now: date,
            };
            const reads: (() => Promise<FxResponse | QuoteResponse>)[] = [
                () => pro.fx(from, to, signal),
            ];
            if (settings.crypto)
                for (const symbol of ["BTC", "ETH"] as const)
                    reads.push(() => pro.crypto(symbol, signal));
            if (settings.metals)
                for (const symbol of ["XAU", "XAG", "XPT", "XPD"] as const)
                    reads.push(() => pro.metal(symbol, signal));
            let updated = 0,
                failed = 0;
            // Seven bounded calls per hour at most. No automatic paid-provider fallback.
            for (const read of reads) {
                signal.throwIfAborted();
                try {
                    const observation = await read();
                    signal.throwIfAborted();
                    await save(observation, settings);
                    updated++;
                } catch {
                    signal.throwIfAborted();
                    failed++;
                }
            }

            return { updated, failed, status: failed ? "partial" : "complete" };
        },
    };
}
