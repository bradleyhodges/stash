import { handle } from "../../redbark/consumer/_lib/handler.ts";
import { createGoldApiReader, type ReadMetalPrice } from "./provider.ts";

interface MetalsCronDependencies {
    secret: string | undefined;
    apiKey: string | undefined;
    syncPrices: (options: {
        signal: AbortSignal;
        readPrice: ReadMetalPrice;
    }) => Promise<Record<string, unknown>>;
    report: () => void;
    fetcher?: typeof fetch;
}

/** Authentication precedes provider construction and any database job claims. */
export function handleMetalsRequest(
    request: Request,
    deps: MetalsCronDependencies,
): Promise<Response> {
    return handle(request, false, {
        secret: deps.secret,
        budgetMs: 45_000,
        failureCode: "metal_prices_failed",
        failureMessage:
            "Precious metal prices failed; inspect precious_metal_request",
        async run(_enqueue, signal) {
            if (!deps.apiKey?.trim())
                return {
                    updated: 0,
                    failed: 0,
                    skipped: 3,
                    status: "complete",
                    skippedReason: "not_configured",
                };
            return deps.syncPrices({
                signal,
                readPrice: createGoldApiReader(deps.apiKey, deps.fetcher),
            });
        },
        report: deps.report,
    });
}
