import type { RedbarkErrorBody } from "./types.ts";

/** Response diagnostics, without request headers or credentials. */
export interface ResponseMetadata {
    status: number;
    requestId: string | null;
    version: string | null;
    idempotencyKey: string | null;
    idempotentReplayed: boolean;
    rateLimit: {
        limit: number | null;
        remaining: number | null;
        reset: number | null;
    };
    retryAfterMs: number | null;
    /** The provider scan hit a ceiling; narrow the date window before reconciling. */
    truncated: boolean;
}

/** HTTP failure. Inspect `error` explicitly; the message never includes response data. */
export class RedbarkApiError extends Error {
    readonly name = "RedbarkApiError";
    readonly metadata: ResponseMetadata;
    readonly error: RedbarkErrorBody["error"] | null;

    constructor(
        metadata: ResponseMetadata,
        error: RedbarkErrorBody["error"] | null,
        options?: ErrorOptions,
    ) {
        super(`Redbark API request failed (HTTP ${metadata.status}).`, options);
        this.metadata = metadata;
        this.error = error;
    }

    get status(): number {
        return this.metadata.status;
    }

    get requestId(): string | null {
        return this.metadata.requestId;
    }
}

/** Local validation, networking, cancellation, deadline or response protocol failure. */
export class RedbarkClientError extends Error {
    readonly name = "RedbarkClientError";
    readonly code:
        | "configuration"
        | "validation"
        | "network"
        | "timeout"
        | "aborted"
        | "invalid_response"
        | "pagination";

    constructor(
        code: RedbarkClientError["code"],
        message: string,
        options?: ErrorOptions,
    ) {
        super(message, options);
        this.code = code;
    }
}
