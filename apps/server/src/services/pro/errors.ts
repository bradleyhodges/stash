import { proActivationTransportMessage } from "@repo/setup/license";

const DEFAULT_RETRY_AFTER_MS = 30_000;

const ERROR_MESSAGES = {
    backup_conflict:
        "Another remote backup is pending or its metadata changed.",
    upload_expired: "The remote backup upload reservation expired.",
    upload_incomplete: "The remote backup upload has not finished.",
    verification_failed: "The remote backup did not pass verification.",
    backup_invalid: "The local backup archive could not be read safely.",
    backup_encryption_required:
        "Enable backup encryption and save a recovery key before uploading a remote backup.",
    invalid_request: "The Pro request is invalid.",
    insecure_pro_activation_transport: proActivationTransportMessage,
    credential_recipient_expired:
        "The secure activation request expired. Try again.",
    invalid_credentials: "The saved Pro identity could not be verified.",
    invalid_license: "The product key or subscription could not be verified.",
    license_revoked: "The Pro license needs attention.",
    activation_conflict: "The key or subscription is already activated.",
    activation_pending:
        "A different activation is pending. Explicit replacement is required.",
    rate_limited: "The Pro service is temporarily limiting requests.",
    request_timeout: "The Pro request timed out.",
    service_unavailable: "The Pro service is temporarily unavailable.",
    pro_tls_failed: "Stash could not establish a secure connection to Pro.",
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

export type ProErrorCode = keyof typeof ERROR_MESSAGES;

const RETRYABLE_ERRORS = new Set<ProErrorCode>([
    "upload_incomplete",
    "rate_limited",
    "request_timeout",
    "service_unavailable",
    "pro_tls_failed",
    "service_unconfigured",
    "invalid_response",
    "busy",
    "retry_deferred",
]);

export const propertyFailureOperations = [
    "property_search",
    "property_value",
] as const;

export const propertyFailureStages = [
    "browser_launch",
    "browser_setup",
    "provider_navigation",
    "estimate_extraction",
    "provider_request",
    "provider_timeout",
    "provider_status",
    "provider_body",
    "provider_schema",
    "response_schema",
    "cache_read",
    "cache_write",
] as const;

export const propertyFailureReasons = [
    "browser_unavailable",
    "browser_setup_failed",
    "provider_blocked",
    "provider_rate_limited",
    "provider_unavailable",
    "property_not_found",
    "provider_redirect_invalid",
    "provider_navigation_failed",
    "provider_navigation_timeout",
    "estimate_unavailable",
    "estimate_invalid",
    "estimate_timeout",
    "estimate_extraction_failed",
    "operation_timeout",
    "provider_request_failed",
    "provider_response_invalid",
    "cache_read_failed",
    "cache_write_failed",
] as const;

export type PropertyFailureOperation =
    (typeof propertyFailureOperations)[number];
export type PropertyFailureStage = (typeof propertyFailureStages)[number];
export type PropertyFailureReason = (typeof propertyFailureReasons)[number];

/** Hosted property failure evidence from the bounded operation, stage and reason allowlists. */
export interface PropertyFailureDiagnostics {
    providerOperation: PropertyFailureOperation;
    providerStage: PropertyFailureStage;
    providerReason: PropertyFailureReason;
    providerStatus?: number;
}

/** Safe transport evidence for operators with allowlisted references to upstream requests. */
export interface ProFailureDiagnostics {
    stage: "transport" | "response" | "validation";
    status?: number;
    requestId?: string;
    property?: PropertyFailureDiagnostics;
}

export const proErrorCodes = Object.keys(ERROR_MESSAGES) as [
    ProErrorCode,
    ...ProErrorCode[],
];

/** Provide a fixed public message and retain local causes for sanitized administrator diagnostics. */
export class ProError extends Error {
    readonly retryable: boolean;

    constructor(
        readonly code: ProErrorCode,
        readonly retryAfterMs = DEFAULT_RETRY_AFTER_MS,
        readonly diagnostics?: ProFailureDiagnostics,
        options?: ErrorOptions,
    ) {
        super(ERROR_MESSAGES[code], options);
        this.name = "ProError";
        this.retryable = RETRYABLE_ERRORS.has(code);
    }
}

/** Preserve deliberate cancellation without generating infrastructure failures. */
export const cancelled = (signal?: AbortSignal): void => {
    if (signal?.aborted) throw new ProError("cancelled");
};

/** Keep public messages static while retaining a local exception for administrator diagnostics. */
export const safeError = (error: unknown): ProError => {
    return error instanceof ProError
        ? error
        : new ProError(
              "service_unavailable",
              DEFAULT_RETRY_AFTER_MS,
              undefined,
              error instanceof Error ? { cause: error } : undefined,
          );
};
