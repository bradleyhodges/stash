import { timingSafeEqual } from "node:crypto";
import { isPortalCsrfToken } from "../auth/csrf-token";

/** Compare the submitted double-submit token against the actual cookie, never a request header fallback. */
export const validWealthCsrf = (cookie: unknown, submitted: unknown): boolean =>
    isPortalCsrfToken(cookie) &&
    isPortalCsrfToken(submitted) &&
    timingSafeEqual(Buffer.from(cookie), Buffer.from(submitted));

/** Explicit public origin supports reverse proxies without trusting forwarded host headers. */
export function validWealthOrigin(
    request: Request,
    configuredOrigin = process.env.STASH_PUBLIC_ORIGIN ??
        process.env.NEXTAUTH_URL,
): boolean {
    try {
        const expected = new URL(configuredOrigin ?? request.url);
        if (
            !["https:", "http:"].includes(expected.protocol) ||
            expected.username ||
            expected.password
        )
            return false;
        if (
            configuredOrigin &&
            (expected.pathname !== "/" || expected.search || expected.hash)
        )
            return false;
        return request.headers.get("origin") === expected.origin;
    } catch {
        return false;
    }
}

export class WealthAccessError extends Error {
    constructor(
        message: string,
        public readonly status: number = 400,
    ) {
        super(message);
        this.name = "WealthAccessError";
    }
}

/** Count actual stream bytes; bulk endpoints may explicitly raise the 16 KiB default. */
export async function readWealthJson(
    request: Request,
    maximumBytes = 16_384,
): Promise<unknown> {
    if (
        request.headers
            .get("content-type")
            ?.split(";")[0]
            ?.trim()
            .toLowerCase() !== "application/json"
    ) {
        throw new WealthAccessError("Send JSON data", 415);
    }
    const reader = request.body?.getReader();
    if (!reader) throw new WealthAccessError("Request body is required");
    const chunks: Uint8Array[] = [];
    let size = 0;
    let interruption: WealthAccessError | null = null;
    const interrupt = () => {
        if (interruption) return;
        interruption = new WealthAccessError(
            "Request body was interrupted or timed out",
            408,
        );
        void reader.cancel(interruption).catch(() => undefined);
    };
    const deadline = setTimeout(interrupt, 15_000);
    request.signal.addEventListener("abort", interrupt, { once: true });
    if (request.signal.aborted) interrupt();
    try {
        while (true) {
            const chunk = await reader.read();
            if (interruption) throw interruption;
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > maximumBytes) {
                // Reject promptly even if a disconnected source never completes cancellation.
                void reader.cancel().catch(() => undefined);
                throw new WealthAccessError("Request is too large", 413);
            }
            chunks.push(chunk.value);
        }
    } finally {
        clearTimeout(deadline);
        request.signal.removeEventListener("abort", interrupt);
        reader.releaseLock();
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        throw new WealthAccessError("Request must contain valid JSON");
    }
}
