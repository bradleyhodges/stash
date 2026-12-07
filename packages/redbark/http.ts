import { RedbarkClientError, type ResponseMetadata } from "./errors.ts";

const MAX_HEADER_VALUE_LENGTH = 8_192;

/**
 * Validates a bounded integer used by the transport configuration.
 *
 * @param value - The proposed configuration value.
 * @param name - The setting name to report on failure.
 * @param minimum - The inclusive lower bound.
 * @param maximum - The inclusive upper bound.
 *
 * @returns The validated value.
 *
 * @throws {RedbarkClientError} If the value is outside the supported integer range.
 */
export const integer = (
    value: number,
    name: string,
    minimum: number,
    maximum: number,
): number => {
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
        throw new RedbarkClientError(
            "configuration",
            `${name} must be an integer between ${minimum} and ${maximum}.`,
        );

    return value;
};

/**
 * Checks that a request header contains a nonblank, printable ASCII value.
 *
 * @param value - The proposed header value.
 * @param name - The field name to report on failure.
 * @param maximum - The maximum length in characters.
 *
 * @returns The original value after validation.
 *
 * @throws {RedbarkClientError} If the value is blank, oversized or contains unsupported characters.
 */
export const headerValue = (
    value: string,
    name: string,
    maximum: number = MAX_HEADER_VALUE_LENGTH,
): string => {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.length > maximum ||
        /[^\x20-\x7e]/.test(value)
    )
        throw new RedbarkClientError(
            "validation",
            `${name} must be a nonempty printable ASCII string of at most ${maximum} characters.`,
        );

    return value;
};

/**
 * Extracts Redbark's request identifiers, rate limits and retry instructions.
 *
 * @param response - The provider response whose headers describe the request outcome.
 *
 * @returns Response metadata with unavailable numeric headers represented by null.
 */
export const metadata = (response: Response): ResponseMetadata => {
    const readNumericHeader = (name: string): number | null => {
        const value = response.headers.get(name);
        if (!value?.trim()) return null;

        const parsed = Number(value);

        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    };

    // Retry-After can express a relative delay or the date when the client may retry
    const retry = response.headers.get("retry-after");
    let retryAfterMs: number | null = null;
    if (retry !== null) {
        const milliseconds = /^\d+(\.\d+)?$/.test(retry.trim())
            ? Number(retry) * 1000
            : Date.parse(retry) - Date.now();
        if (Number.isFinite(milliseconds))
            retryAfterMs = Math.max(0, milliseconds);
    }

    return {
        status: response.status,
        requestId: response.headers.get("request-id"),
        version: response.headers.get("redbark-version"),
        idempotencyKey: response.headers.get("idempotency-key"),
        idempotentReplayed:
            response.headers.get("idempotent-replayed") === "true",
        rateLimit: {
            limit: readNumericHeader("x-ratelimit-limit"),
            remaining: readNumericHeader("x-ratelimit-remaining"),
            reset: readNumericHeader("x-ratelimit-reset"),
        },
        retryAfterMs,
        truncated: response.headers.get("x-redbark-truncated") === "true",
    };
};

/**
 * Lets cancellation settle a request even when a custom fetch ignores the signal.
 *
 * @param promise - The pending operation that may continue after cancellation.
 * @param signal - The source of the cancellation reason.
 *
 * @returns The operation result or a rejection with the cancellation reason.
 */
export const abortable = <T>(
    promise: Promise<T>,
    signal: AbortSignal,
): Promise<T> => {
    return new Promise((resolve, reject) => {
        const abort = (): void => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });

        // Observe settlement so a late rejection is handled after cancellation
        promise
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) abort();
    });
};

/**
 * Waits between retry attempts while honoring the request's original deadline.
 *
 * @param ms - The retry delay in milliseconds.
 * @param signal - The request signal shared across attempts.
 *
 * @returns A promise that resolves after the delay or rejects on abort.
 */
export const delay = (ms: number, signal: AbortSignal): Promise<void> => {
    return new Promise((resolve, reject) => {
        const abort = (): void => {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            reject(signal.reason);
        };

        // Whichever path settles first releases the cancellation listener
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
        }, ms);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
    });
};

/**
 * Bounds the decoded response body before parsing unverified JSON.
 *
 * @param response - The response with a readable body stream.
 * @param maxBytes - The maximum decoded body size in bytes.
 * @param signal - The request signal covering both headers and body consumption.
 *
 * @returns The parsed payload for the caller to validate.
 *
 * @throws {RedbarkClientError} If the response is missing, oversized or invalid JSON.
 */
export const readJson = async (
    response: Response,
    maxBytes: number,
    signal: AbortSignal,
): Promise<unknown> => {
    if (!response.body)
        throw new RedbarkClientError(
            "invalid_response",
            "Redbark returned an empty response.",
        );

    // Use one decoder so multibyte characters can span response chunks
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let bytes = 0;
    let complete = false;

    try {
        while (true) {
            const { value, done } = await abortable(reader.read(), signal);
            if (done) {
                complete = true;
                break;
            }

            // Reject oversized responses before accumulating more decoded text
            bytes += value.byteLength;
            if (bytes > maxBytes)
                throw new RedbarkClientError(
                    "invalid_response",
                    "Redbark response exceeds maxResponseBytes.",
                );
            text += decoder.decode(value, { stream: true });
        }

        text += decoder.decode();

        try {
            return JSON.parse(text) as unknown;
        } catch (error) {
            throw new RedbarkClientError(
                "invalid_response",
                "Redbark returned invalid JSON.",
                { cause: error },
            );
        }
    } finally {
        // Cancel unread data without replacing the original error on cleanup
        if (!complete) void reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
