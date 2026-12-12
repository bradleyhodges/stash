import "server-only";

import { z } from "zod";
import {
    type MerchantPlaceResult,
    type MerchantSearchResult,
    merchantPlaceResult,
    merchantSearchResult,
} from "./community-contracts";

const FALLBACK_ORIGIN = "https://merchants.usestash.net";
const MAXIMUM_JSON_BYTES = 192 * 1024;

export class MerchantRemoteError extends Error {
    readonly status: number;
    readonly retryAfter: number | null;

    constructor(status: number, retryAfter: number | null = null) {
        super("Merchant service request failed");
        this.status = status;
        this.retryAfter = retryAfter;
    }
}

/** Returns hosted summaries for explicitly supplied business search text or a selected ID. */
export const searchMerchantContributions = async (
    input: { query: string } | { id: string },
    signal?: AbortSignal,
): Promise<MerchantSearchResult[]> => {
    const response = await merchantRequest(
        "/v1/search",
        input,
        fetch,
        signal,
        5000,
    );
    const schema = z.strictObject({
        merchants: z.array(merchantSearchResult).max(30),
    });

    return schema.parse(await readMerchantJson(response)).merchants;
};

/** Searches for a public place from text explicitly entered for geocoding. */
export const geocodeMerchantContribution = async (
    query: string,
    signal?: AbortSignal,
): Promise<MerchantPlaceResult[]> => {
    const response = await merchantRequest(
        "/v1/geocode",
        { query },
        fetch,
        signal,
        8000,
    );
    const schema = z.strictObject({
        places: z.array(merchantPlaceResult).max(20),
    });

    return schema.parse(await readMerchantJson(response)).places;
};

/** Posts a free contribution request to a fixed service origin without session or Pro credentials. */
export const merchantRequest = async (
    path:
        | "/v1/search"
        | "/v1/geocode"
        | "/v1/contributions"
        | "/v1/withdrawals",
    input: FormData | Record<string, unknown>,
    fetcher: typeof fetch,
    signal?: AbortSignal,
    timeout = 30_000,
    allowance?: string | null,
): Promise<Response> => {
    // Resolve only an operator-configured HTTPS origin and reject redirects
    const origin = new URL(
        process.env.MERCHANT_CONTRIBUTION_ORIGIN || FALLBACK_ORIGIN,
    );
    if (
        origin.protocol !== "https:" ||
        origin.username ||
        origin.password ||
        origin.href !== `${origin.origin}/`
    )
        throw new Error("Invalid merchant contribution origin");

    const deadline = AbortSignal.timeout(timeout);
    const deadlineSignal = signal
        ? AbortSignal.any([signal, deadline])
        : deadline;
    const form = input instanceof FormData;

    // A short-lived allowance belongs only to the official submission endpoint
    const headers = new Headers();
    if (!form) headers.set("content-type", "application/json");
    if (
        allowance &&
        path === "/v1/contributions" &&
        origin.origin === FALLBACK_ORIGIN
    )
        headers.set("X-Stash-Merchant-Pass", allowance);

    const response = await fetcher(new URL(path, origin), {
        method: "POST",
        body: form ? input : JSON.stringify(input),
        headers,
        cache: "no-store",
        redirect: "error",
        signal: deadlineSignal,
    });

    // Keep server response bodies out of local errors and diagnostics
    if (!response.ok) {
        const value = response.headers.get("retry-after");
        const delay = value && /^\d+$/.test(value) ? Number(value) : null;
        const retryAfter = delay === null ? null : Math.min(delay, 86_400);
        await response.body?.cancel();
        throw new MerchantRemoteError(response.status, retryAfter);
    }

    return response;
};

/** Reads bounded JSON while enforcing the limit on the decoded stream. */
export const readMerchantJson = async (response: Response): Promise<unknown> =>
    JSON.parse(
        (await readMerchantBytes(response, MAXIMUM_JSON_BYTES)).toString(
            "utf8",
        ),
    );

/** Reads an HTTP body up to a fixed byte limit even when its length is unknown. */
export const readMerchantBytes = async (
    response: Response,
    maximum: number,
): Promise<Buffer> => {
    if (!response.body) throw new Error("Merchant response is empty");

    // Count streamed bytes rather than trusting a length header or compression ratio
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;

    try {
        for (;;) {
            const part = await reader.read();
            if (part.done) break;

            size += part.value.byteLength;
            if (size > maximum)
                throw new Error("Merchant response exceeds its size limit");
            parts.push(part.value);
        }

        return Buffer.concat(parts, size);
    } catch (error) {
        await reader.cancel().catch(() => undefined);
        throw error;
    } finally {
        reader.releaseLock();
    }
};
