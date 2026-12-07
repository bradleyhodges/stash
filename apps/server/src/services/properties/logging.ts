import { DomainError } from "@repo/database/query";
import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";
import { IdentifierError } from "@repo/shared/records/identifiers";
import {
    ProError,
    type PropertyFailureReason,
    propertyFailureOperations,
    propertyFailureReasons,
    propertyFailureStages,
} from "../pro/errors.js";

const PROVIDER_FAILURE_EXPLANATIONS: Record<PropertyFailureReason, string> = {
    browser_unavailable: "The hosted browser could not be started",
    browser_setup_failed: "The hosted browser could not be configured",
    provider_blocked: "Realestate.com.au refused automated access",
    provider_rate_limited: "Realestate.com.au limited the request rate",
    provider_unavailable: "Realestate.com.au was unavailable",
    property_not_found: "Realestate.com.au did not find this property",
    provider_redirect_invalid:
        "Realestate.com.au redirected outside the supported property page",
    provider_navigation_failed:
        "The hosted browser could not open the property page",
    provider_navigation_timeout:
        "Opening the Realestate.com.au property page timed out",
    estimate_unavailable:
        "Realestate.com.au did not provide a usable property estimate",
    estimate_invalid: "The property estimate failed validation",
    estimate_timeout: "Waiting for the property estimate timed out",
    estimate_extraction_failed:
        "The hosted browser could not read the property estimate",
    operation_timeout: "The hosted property operation exceeded its time limit",
    provider_request_failed: "The hosted request to Realestate.com.au failed",
    provider_response_invalid:
        "Realestate.com.au returned an unsupported response",
    cache_read_failed: "The hosted property cache could not be read",
    cache_write_failed: "The hosted property cache could not be updated",
};

const EXPECTED_FAILURE_CODES = new Set([
    "data_unavailable",
    "fx_unavailable",
    "rate_limited",
    "not_activated",
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
    "write_rejected",
    "invalid_reference",
]);

const REQUEST_ID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Operation = "search" | "save" | "monthly";
type Phase = "entitlement" | "claim" | "fetch" | "complete" | "retry";

interface FailureOptions {
    status: number;
    signal?: AbortSignal;
    propertyId?: string;
    phase?: Phase;
    retryAt?: Date;
    retryScheduled?: boolean;
    superseded?: boolean;
}

type FailureContext = {
    stage?: string;
    upstreamStatus?: number;
    upstreamRequestId?: string;
    providerOperation?: string;
    providerStage?: string;
    providerReason?: PropertyFailureReason;
    providerStatus?: number;
    propertyId?: string;
    phase?: Phase;
    retryAt?: string;
    retryScheduled?: boolean;
    superseded?: boolean;
    summary?: string;
    consequence?: string;
    action?: string;
};

/**
 * Reports a property failure with actionable context for the administrator.
 *
 * @param operation - The property workflow that failed.
 * @param error - The exception from the local or hosted operation.
 * @param options - The result status, request lifetime and optional retry context.
 */
export const reportPropertyFailure = (
    operation: Operation,
    error: unknown,
    options: FailureOptions,
): void => {
    if (
        options.signal?.aborted ||
        (error instanceof ProError && error.code === "cancelled")
    )
        return;

    const code = failureCode(error);
    const context: FailureContext = {};

    // Keep transport data and allowlisted provider evidence distinct for hosted request correlation
    if (error instanceof ProError && error.diagnostics) {
        const diagnostics = error.diagnostics;
        if (["transport", "response", "validation"].includes(diagnostics.stage))
            context.stage = diagnostics.stage;
        if (
            Number.isInteger(diagnostics.status) &&
            diagnostics.status !== undefined &&
            diagnostics.status >= 100 &&
            diagnostics.status <= 599
        )
            context.upstreamStatus = diagnostics.status;
        if (
            typeof diagnostics.requestId === "string" &&
            REQUEST_ID_PATTERN.test(diagnostics.requestId)
        )
            context.upstreamRequestId = diagnostics.requestId;
        const property = diagnostics.property;
        if (
            property &&
            propertyFailureOperations.includes(property.providerOperation) &&
            propertyFailureStages.includes(property.providerStage) &&
            propertyFailureReasons.includes(property.providerReason)
        ) {
            context.providerOperation = property.providerOperation;
            context.providerStage = property.providerStage;
            context.providerReason = property.providerReason;
            if (
                Number.isInteger(property.providerStatus) &&
                property.providerStatus !== undefined &&
                property.providerStatus >= 100 &&
                property.providerStatus <= 599
            )
                context.providerStatus = property.providerStatus;
        }
    }

    // Include the local operation identity and retry outcome when available
    if (options.propertyId && /^[a-z0-9_-]{1,100}$/i.test(options.propertyId))
        context.propertyId = options.propertyId;
    if (options.phase) context.phase = options.phase;
    const retryAt =
        options.retryAt && Number.isFinite(options.retryAt.getTime())
            ? options.retryAt.toISOString()
            : undefined;
    if (retryAt) context.retryAt = retryAt;
    if (options.retryScheduled !== undefined)
        context.retryScheduled = options.retryScheduled;
    if (options.superseded) context.superseded = true;

    // Explain what the failure prevented and give the administrator a next step
    const operationLabel =
        operation === "search"
            ? "Property address search"
            : operation === "save"
              ? "Saving the property"
              : "Monthly property valuation";
    context.summary = `${operationLabel} failed: ${failureExplanation(error, code, context, options.phase)}.`;
    context.consequence = options.superseded
        ? "The property changed during this check. Its current valuation settings were preserved."
        : operation === "monthly"
          ? options.phase === "retry"
              ? "The previous property value is kept. The retry time could not be saved; the current lease will expire."
              : "The previous property value is kept."
          : operation === "search"
            ? "Address suggestions are unavailable. Manual entry remains available."
            : "The property change was not saved.";
    context.action = options.superseded
        ? retryAt
            ? `Other property checks may resume from ${retryAt}.`
            : "The current property settings determine its next check."
        : options.retryScheduled === false
          ? "Inspect the local database error and restore database access. The property can be retried after its current lease expires."
          : code === "not_activated" ||
              code === "invalid_credentials" ||
              code === "invalid_license" ||
              code === "license_revoked"
            ? "Check Stash Pro activation and subscription status in Settings."
            : context.providerReason === "property_not_found" ||
                context.providerReason === "estimate_unavailable" ||
                code === "data_unavailable"
              ? "Check the linked property and use a manual value if an estimate remains unavailable."
              : context.providerReason === "provider_blocked"
                ? operation === "monthly"
                    ? "Allow the scheduled retry. If access remains blocked, the hosted property integration needs attention; use a manual value in the meantime."
                    : "Enter the address manually or retry later. If access remains blocked, the hosted property integration needs attention."
                : context.providerReason === "provider_rate_limited"
                  ? operation === "monthly"
                      ? "Wait for Realestate.com.au's rate limit cooldown and allow the scheduled retry. Avoid repeated manual retries; use a manual value if needed."
                      : "Wait for Realestate.com.au's rate limit cooldown before trying again. You can enter the address manually in the meantime."
                  : context.upstreamRequestId
                    ? "Retry later. If the failure repeats, use upstreamRequestId to find the corresponding hosted worker error."
                    : "Inspect the error details and retry after the underlying service or database issue is resolved.";
    if (retryAt && options.retryScheduled !== false)
        context.action = `Next eligible retry: ${retryAt}. ${context.action}`;

    const details: LogDetails = {
        ...propertyErrorDetails(error),
        operation,
        code,
        status: options.status,
        source: "core",
        ...(operation === "monthly"
            ? {}
            : {
                  method: operation === "search" ? "GET" : "POST",
                  route:
                      operation === "search"
                          ? "/_core/properties/search"
                          : "/_core/properties/command",
              }),
        context,
    };
    const logger = coreApplicationLogger();
    if (EXPECTED_FAILURE_CODES.has(code))
        logger.warn("property.failed", details);
    else logger.error("property.failed", details);
};

/** Classify failures independently from the original exception retained for administrator diagnostics. */
const failureCode = (error: unknown): string => {
    if (error instanceof ProError) return error.code;
    if (error instanceof IdentifierError) return "invalid_reference";
    if (error instanceof DomainError) return "write_rejected";
    if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        typeof error.code === "string"
    ) {
        if (
            error.code === "fx_unavailable" ||
            /^[0-9]{2}[0-9A-Z]{3}$/.test(error.code)
        )
            return error.code;
    }

    return "internal_error";
};

/** Explain the observed failure without attributing a generic hosted error to an unverified provider cause. */
const failureExplanation = (
    error: unknown,
    code: string,
    context: FailureContext,
    phase?: Phase,
): string => {
    if (phase === "retry")
        return "The property retry could not be recorded in the local database";
    if (phase === "claim")
        return "Due properties could not be claimed from the local database";
    if (phase === "complete")
        return "The property estimate could not be applied locally";
    if (context.providerReason) {
        return `${PROVIDER_FAILURE_EXPLANATIONS[context.providerReason]}${context.providerStatus ? ` (HTTP ${context.providerStatus})` : ""}`;
    }
    if (code === "fx_unavailable")
        return "The exchange rate needed to apply the property estimate is unavailable";
    if (code === "data_unavailable")
        return "The hosted property service could not provide an estimate";
    if (code === "request_timeout") return "The request to Stash Pro timed out";
    if (code === "rate_limited") return "Stash Pro limited the request rate";
    if (
        code === "not_activated" ||
        code === "invalid_credentials" ||
        code === "invalid_license" ||
        code === "license_revoked"
    )
        return "Stash Pro activation or subscription verification failed";
    if (error instanceof ProError && error.diagnostics?.stage === "response")
        return "The hosted property service failed without supplying a cause";
    if (error instanceof ProError && error.diagnostics?.stage === "transport")
        return "The connection to Stash Pro failed";
    if (code === "invalid_response")
        return "The Stash Pro response failed local validation";
    if (error instanceof ProError)
        return new ProError(error.code).message.replace(/\.$/, "");

    return "The local property operation failed; the original error is included below";
};

/** Keep Pro messages fixed while preserving the original local exception and its source stack. */
const propertyErrorDetails = (error: unknown): LogDetails => {
    if (!(error instanceof ProError)) return safeErrorDetails(error);

    const message = new ProError(error.code).message;
    const stack = error.stack;
    const frames = stack?.indexOf("\n    at ") ?? -1;

    return safeErrorDetails({
        name: error.name,
        code: error.code,
        message,
        ...(frames >= 0
            ? { stack: `${error.name}: ${message}${stack?.slice(frames)}` }
            : {}),
        ...(error.cause instanceof Error ? { cause: error.cause } : {}),
    });
};
