import type { MetalQuoteInput } from "@repo/shared/wealth/metals/types";
import { z } from "zod/v4";

const API_BASE_URL = "https://www.goldapi.io/api/price";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 65_536;
const MAX_QUOTE_AGE_MS = 7 * 24 * 60 * 60_000;
const MAX_CLOCK_SKEW_MS = 300_000;
const GRAMS_PER_TROY_OUNCE = 31.1034768;

const PRICE_SCHEMA = z.number().positive();
const TIMESTAMP_SCHEMA = z.number().int().positive().max(253402300799);
const MARKET_PRICE_SCHEMA = PRICE_SCHEMA.nullish();
const PRICE_MAP_SCHEMA = z.record(z.string().min(1).max(80), PRICE_SCHEMA);

const MOVEMENT_SCHEMA = z.object({
    value: z.number().nonnegative(),
    percentage: z.number().nonnegative(),
});

const QUOTE_SCHEMA = z.looseObject({
    timestamp: TIMESTAMP_SCHEMA,
    metal: z.enum(["XAU", "XAG", "XPT"]),
    currency: z.string().regex(/^[A-Z]{3}$/),
    exchange: z.string().min(1).max(160).nullish(),
    symbol: z.string().min(1).max(160).nullish(),
    open_time: TIMESTAMP_SCHEMA.nullish(),
    price: PRICE_SCHEMA,
    unit: z.literal("troy_ounce"),
    open_price: MARKET_PRICE_SCHEMA,
    prev_close_price: MARKET_PRICE_SCHEMA,
    low_price: MARKET_PRICE_SCHEMA,
    high_price: MARKET_PRICE_SCHEMA,
    change: z.number().nullish(),
    change_percent: z.number().nullish(),
    ask: MARKET_PRICE_SCHEMA,
    bid: MARKET_PRICE_SCHEMA,
    spread: MOVEMENT_SCHEMA.nullish(),
    range: MOVEMENT_SCHEMA.nullish(),
    price_per_unit: PRICE_MAP_SCHEMA.and(
        z.object({ gram: PRICE_SCHEMA, troy_ounce: PRICE_SCHEMA }),
    ),
    melt_price_per_gram: PRICE_MAP_SCHEMA.nullish(),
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

/**
 * Bound actual decoded response bytes even when Content-Length is absent.
 *
 * @param response - The successful GoldAPI response.
 * @param signal - The combined request and caller cancellation signal.
 *
 * @returns The untrusted JSON payload for schema validation.
 *
 * @throws {GoldApiError} If reading or decoding the body fails.
 */
const boundedJson = async (
    response: Response,
    signal: AbortSignal,
): Promise<unknown> => {
    const reader = response.body?.getReader();
    if (!reader) throw new GoldApiError("goldapi_invalid_response");

    const cancel = (): void => {
        void reader.cancel().catch(() => undefined);
    };

    signal.addEventListener("abort", cancel, { once: true });
    try {
        signal.throwIfAborted();
        if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES)
            throw new GoldApiError("goldapi_invalid_response");

        const chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
            const { done, value } = await reader.read();
            signal.throwIfAborted();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_RESPONSE_BYTES)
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
};

/**
 * Create a single-attempt reader for GoldAPI quotes.
 *
 * @param key - The configured credential, sent only to the fixed provider origin.
 * @param fetcher - The network client configured for this instance.
 *
 * @returns A reader that validates units, freshness and response identity.
 *
 * @throws {GoldApiError} If the configured credential is missing or invalid.
 */
export const createGoldApiReader = (
    key: string | undefined,
    fetcher: typeof fetch = fetch,
): ReadMetalPrice => {
    if (!key?.trim() || key.length > 1024 || /[\r\n]/.test(key))
        throw new GoldApiError("goldapi_not_configured");

    return async (metal, currency, signal) => {
        if (
            !["XAU", "XAG", "XPT"].includes(metal) ||
            !/^[A-Z]{3}$/.test(currency)
        )
            throw new GoldApiError("goldapi_invalid_request");

        // Use the same deadline for headers and the streamed body
        const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
        const abort = AbortSignal.any([signal, timeout]);
        try {
            abort.throwIfAborted();
            const response = await fetcher(
                `${API_BASE_URL}/${metal}/${currency}`,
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

            // Check the provider's shape before allowing any values into persistence
            const payload = await boundedJson(response, abort);
            const parsed = QUOTE_SCHEMA.safeParse(payload);
            if (!parsed.success)
                throw new GoldApiError("goldapi_invalid_response", {
                    cause: parsed.error,
                });

            const data = parsed.data;
            const observedAt = data.timestamp * 1000;
            const now = Date.now();

            // Tolerate market closures while rejecting mismatched identities, units or observation times
            if (
                data.metal !== metal ||
                data.currency !== currency ||
                observedAt > now + MAX_CLOCK_SKEW_MS ||
                observedAt < now - MAX_QUOTE_AGE_MS ||
                Math.abs(data.price - data.price_per_unit.troy_ounce) > 0.01 ||
                Math.abs(
                    data.price / GRAMS_PER_TROY_OUNCE -
                        data.price_per_unit.gram,
                ) > Math.max(0.0001, data.price_per_unit.gram * 0.001)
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
            // Preserve the caller cancellation reason when both signals are aborted
            if (signal.aborted)
                throw new GoldApiError("goldapi_cancelled", { cause: error });
            if (timeout.aborted)
                throw new GoldApiError("goldapi_timeout", { cause: error });
            if (error instanceof GoldApiError) throw error;
            throw new GoldApiError("goldapi_unavailable", { cause: error });
        }
    };
};
