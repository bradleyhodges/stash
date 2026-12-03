import type { MetalQuoteInput } from "@repo/shared/wealth/metals/types";
import { z } from "zod/v4";

const price = z.number().positive();
const timestamp = z.number().int().positive().max(253402300799);
const marketPrice = price.nullish();
const priceMap = z.record(z.string().min(1).max(80), price);
const movement = z.object({
    value: z.number().nonnegative(),
    percentage: z.number().nonnegative(),
});
const quote = z.looseObject({
    timestamp,
    metal: z.enum(["XAU", "XAG", "XPT"]),
    currency: z.string().regex(/^[A-Z]{3}$/),
    exchange: z.string().min(1).max(160).nullish(),
    symbol: z.string().min(1).max(160).nullish(),
    open_time: timestamp.nullish(),
    price,
    unit: z.literal("troy_ounce"),
    open_price: marketPrice,
    prev_close_price: marketPrice,
    low_price: marketPrice,
    high_price: marketPrice,
    change: z.number().nullish(),
    change_percent: z.number().nullish(),
    ask: marketPrice,
    bid: marketPrice,
    spread: movement.nullish(),
    range: movement.nullish(),
    price_per_unit: priceMap.and(z.object({ gram: price, troy_ounce: price })),
    melt_price_per_gram: priceMap.nullish(),
    currency_info: z
        .record(z.string().min(1).max(80), z.string().max(500))
        .nullish(),
});

export type ReadMetalPrice = (
    metal: MetalQuoteInput["metal"],
    currency: string,
    signal: AbortSignal,
) => Promise<MetalQuoteInput>;

export class GoldApiError extends Error {
    readonly code:
        | "goldapi_not_configured"
        | "goldapi_invalid_request"
        | "goldapi_credentials"
        | "goldapi_rate_limited"
        | "goldapi_unavailable"
        | "goldapi_invalid_response"
        | "goldapi_timeout"
        | "goldapi_cancelled";

    constructor(
        code: GoldApiError["code"],
        options?: ErrorOptions,
        readonly status?: number,
    ) {
        super(code, options);
        this.code = code;
    }
}

async function boundedJson(
    response: Response,
    signal: AbortSignal,
): Promise<unknown> {
    const limit = 65_536;
    const reader = response.body?.getReader();
    if (!reader) throw new GoldApiError("goldapi_invalid_response");
    const cancel = () => {
        void reader.cancel().catch(() => undefined);
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
        signal.throwIfAborted();
        if (Number(response.headers.get("content-length")) > limit)
            throw new GoldApiError("goldapi_invalid_response");
        const chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
            const { done, value } = await reader.read();
            signal.throwIfAborted();
            if (done) break;
            size += value.byteLength;
            if (size > limit)
                throw new GoldApiError("goldapi_invalid_response");
            chunks.push(value);
        }

        return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    } catch (error) {
        await reader.cancel().catch(() => undefined);
        throw new GoldApiError("goldapi_invalid_response", { cause: error });
    } finally {
        signal.removeEventListener("abort", cancel);
        reader.releaseLock();
    }
}

/** Fixed host, bounded responses and no retries protect credentials and the monthly request allowance. */
export function createGoldApiReader(
    key: string | undefined,
    fetcher: typeof fetch = fetch,
): ReadMetalPrice {
    if (!key?.trim() || key.length > 1024 || /[\r\n]/.test(key))
        throw new GoldApiError("goldapi_not_configured");

    return async (metal, currency, signal) => {
        if (
            !["XAU", "XAG", "XPT"].includes(metal) ||
            !/^[A-Z]{3}$/.test(currency)
        )
            throw new GoldApiError("goldapi_invalid_request");
        const timeout = AbortSignal.timeout(10_000);
        const abort = AbortSignal.any([signal, timeout]);
        try {
            abort.throwIfAborted();
            const response = await fetcher(
                `https://www.goldapi.io/api/price/${metal}/${currency}`,
                {
                    method: "GET",
                    cache: "no-store",
                    redirect: "error",
                    signal: abort,
                    headers: {
                        "x-access-token": key,
                        Accept: "application/json",
                    },
                },
            );
            if (!response.ok) {
                await response.body?.cancel().catch(() => undefined);
                throw new GoldApiError(
                    response.status === 401 || response.status === 403
                        ? "goldapi_credentials"
                        : response.status === 429
                          ? "goldapi_rate_limited"
                          : "goldapi_unavailable",
                    undefined,
                    response.status,
                );
            }
            const payload = await boundedJson(response, abort);
            const parsed = quote.safeParse(payload);
            if (!parsed.success)
                throw new GoldApiError("goldapi_invalid_response", {
                    cause: parsed.error,
                });
            const data = parsed.data;
            const observedAt = data.timestamp * 1000;
            const now = Date.now();
            // Permit long market closures while rejecting old observations presented as current.
            const maxQuoteAge = 7 * 24 * 60 * 60_000;
            if (
                data.metal !== metal ||
                data.currency !== currency ||
                observedAt > now + 300_000 ||
                observedAt < now - maxQuoteAge ||
                Math.abs(data.price - data.price_per_unit.troy_ounce) > 0.01 ||
                Math.abs(data.price / 31.1034768 - data.price_per_unit.gram) >
                    Math.max(0.0001, data.price_per_unit.gram * 0.001)
            )
                throw new GoldApiError("goldapi_invalid_response");

            return {
                metal,
                currency,
                observedAt: new Date(observedAt).toISOString(),
                marketOpenAt: data.open_time
                    ? new Date(data.open_time * 1000).toISOString()
                    : null,
                exchange: data.exchange ?? null,
                symbol: data.symbol ?? null,
                pricePerGram: data.price_per_unit.gram,
                pricePerTroyOunce: data.price,
                openPrice: data.open_price ?? null,
                previousClosePrice: data.prev_close_price ?? null,
                lowPrice: data.low_price ?? null,
                highPrice: data.high_price ?? null,
                change: data.change ?? null,
                changePercent: data.change_percent ?? null,
                ask: data.ask ?? null,
                bid: data.bid ?? null,
                spread: data.spread ?? null,
                range: data.range ?? null,
                pricePerUnit: data.price_per_unit,
                meltPricePerGram: data.melt_price_per_gram ?? {},
                currencyInfo: data.currency_info ?? {},
                raw: payload as Record<string, unknown>,
            };
        } catch (error) {
            if (signal.aborted)
                throw new GoldApiError("goldapi_cancelled", { cause: error });
            if (timeout.aborted)
                throw new GoldApiError("goldapi_timeout", { cause: error });
            if (error instanceof GoldApiError) throw error;
            throw new GoldApiError("goldapi_unavailable", { cause: error });
        }
    };
}
