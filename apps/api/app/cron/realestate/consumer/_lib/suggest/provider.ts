import { z } from "zod/v4";

const link = z.looseObject({
    href: z.string().optional(),
});
const suggestion = z.looseObject({
    _links: z
        .object({
            self: link,
        })
        .optional(),
    display: z.object({
        subtext: z.string().min(1),
        text: z.string().min(1),
    }),
    id: z.string().min(1).max(255),
    source: z
        .object({
            streetName: z.string().min(1).max(255),
            suburb: z.string().min(1).max(255),
            streetNumber: z.string().min(1).max(255),
            shortAddress: z.string().min(1).max(255),
            state: z.string().min(1).max(3),
            url: z.url().optional(),
            streetType: z.string().min(1).max(255),
            postcode: z.string().min(1).max(255),
            street: z.string().min(1).max(255),
            streetNumberFrom: z.string().min(1).max(255),
        })
        .optional(),
    type: z.enum(["address"]),
});
const suggestions = z.array(suggestion);
const count = z.number().int().positive();
const links = z.looseObject({
    self: link,
});
export const realestateSuggestResponse = z.object({
    _embedded: z.object({ suggestions }),
    _links: links,
    count: count,
});

export type ReadRealestateResponse = (
    signal: AbortSignal,
) => Promise<realestateSuggestResponse>;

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

    constructor(code: GoldApiError["code"]) {
        super(code);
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
    } catch {
        await reader.cancel().catch(() => undefined);
        throw new GoldApiError("goldapi_invalid_response");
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
                );
            }
            const payload = await boundedJson(response, abort);
            const parsed = quote.safeParse(payload);
            if (!parsed.success)
                throw new GoldApiError("goldapi_invalid_response");
            const data = parsed.data;
            if (
                data.metal !== metal ||
                data.currency !== currency ||
                data.timestamp * 1000 > Date.now() + 300_000 ||
                Math.abs(data.price - data.price_per_unit.troy_ounce) > 0.01 ||
                Math.abs(data.price / 31.1034768 - data.price_per_unit.gram) >
                    Math.max(0.0001, data.price_per_unit.gram * 0.001)
            )
                throw new GoldApiError("goldapi_invalid_response");
            return {
                metal,
                currency,
                observedAt: new Date(data.timestamp * 1000).toISOString(),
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
            if (signal.aborted) throw new GoldApiError("goldapi_cancelled");
            if (timeout.aborted) throw new GoldApiError("goldapi_timeout");
            if (error instanceof GoldApiError) throw error;
            throw new GoldApiError("goldapi_unavailable");
        }
    };
}
