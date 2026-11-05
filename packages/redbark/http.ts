import { RedbarkClientError, type ResponseMetadata } from "./errors.ts";

export function integer(
    value: number,
    name: string,
    minimum: number,
    maximum: number,
): number {
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
        throw new RedbarkClientError(
            "configuration",
            `${name} must be an integer between ${minimum} and ${maximum}.`,
        );
    }

    return value;
}

export function headerValue(
    value: string,
    name: string,
    maximum = 8192,
): string {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.length > maximum ||
        /[^\x20-\x7e]/.test(value)
    ) {
        throw new RedbarkClientError(
            "validation",
            `${name} must be a nonempty printable ASCII string of at most ${maximum} characters.`,
        );
    }

    return value;
}

export function metadata(response: Response): ResponseMetadata {
    const number = (name: string) => {
        const value = response.headers.get(name);
        if (!value?.trim()) return null;
        const parsed = Number(value);

        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    };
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
            limit: number("x-ratelimit-limit"),
            remaining: number("x-ratelimit-remaining"),
            reset: number("x-ratelimit-reset"),
        },
        retryAfterMs,
        truncated: response.headers.get("x-redbark-truncated") === "true",
    };
}

/** Race even custom fetch implementations against cancellation, removing listeners afterwards. */
export function abortable<T>(
    promise: Promise<T>,
    signal: AbortSignal,
): Promise<T> {
    return new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        promise
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) abort();
    });
}

export function delay(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const abort = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", abort);
            resolve();
        }, ms);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
    });
}

/** Limit decoded bytes, including compressed responses, before parsing JSON. */
export async function readJson(
    response: Response,
    maxBytes: number,
    signal: AbortSignal,
): Promise<unknown> {
    if (!response.body)
        throw new RedbarkClientError(
            "invalid_response",
            "Redbark returned an empty response.",
        );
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
        if (!complete) void reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
