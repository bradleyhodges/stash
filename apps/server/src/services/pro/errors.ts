const messages = {
    backup_conflict:
        "Another remote backup is pending or its metadata changed.",
    upload_expired: "The remote backup upload reservation expired.",
    upload_incomplete: "The remote backup upload has not finished.",
    verification_failed: "The remote backup did not pass verification.",
    backup_invalid: "The local backup archive could not be read safely.",
    invalid_request: "The Pro request is invalid.",
    invalid_credentials: "The saved Pro identity could not be verified.",
    invalid_license: "The product key or subscription could not be verified.",
    license_revoked: "The Pro license needs attention.",
    activation_conflict: "The key or subscription is already activated.",
    activation_pending:
        "A different activation is pending. Explicit replacement is required.",
    rate_limited: "The Pro service is temporarily limiting requests.",
    request_timeout: "The Pro request timed out.",
    service_unavailable: "The Pro service is temporarily unavailable.",
    service_unconfigured: "The Pro service is not configured.",
    invalid_response: "The Pro service returned an invalid response.",
    data_unavailable: "The requested data is unavailable.",
    not_found: "The Pro endpoint is unavailable.",
    method_not_allowed: "The Pro endpoint does not accept this request.",
    payload_too_large: "The Pro request exceeds its size limit.",
    unsupported_media_type: "The Pro request encoding is unsupported.",
    storage_unavailable: "The saved Pro state could not be accessed safely.",
    busy: "Another Pro operation is in progress.",
    retry_deferred: "The Pro retry is scheduled for later.",
    cancelled: "The Pro operation was cancelled.",
    not_activated: "This instance has not been activated.",
} as const;

export type ProErrorCode = keyof typeof messages;
/** Safe transport evidence for operators; excludes URLs, headers and response bodies. */
export interface ProFailureDiagnostics {
    stage: "transport" | "response" | "validation";
    status?: number;
    requestId?: string;
}
export const proErrorCodes = Object.keys(messages) as [
    ProErrorCode,
    ...ProErrorCode[],
];
const transient = new Set<ProErrorCode>([
    "upload_incomplete",
    "rate_limited",
    "request_timeout",
    "service_unavailable",
    "service_unconfigured",
    "invalid_response",
    "busy",
    "retry_deferred",
]);

/** Only allowlisted codes and static text cross logging or UI boundaries. */
export class ProError extends Error {
    readonly retryable: boolean;
    constructor(
        readonly code: ProErrorCode,
        readonly retryAfterMs = 30_000,
        readonly diagnostics?: ProFailureDiagnostics,
    ) {
        super(messages[code]);
        this.name = "ProError";
        this.retryable = transient.has(code);
    }
}

export function cancelled(signal?: AbortSignal): void {
    if (signal?.aborted) throw new ProError("cancelled");
}

export function safeError(error: unknown): ProError {
    return error instanceof ProError
        ? error
        : new ProError("service_unavailable");
}
