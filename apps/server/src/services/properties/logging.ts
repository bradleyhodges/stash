import { DomainError } from "@repo/database/query";
import type { LogDetails } from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";
import { IdentifierError } from "@repo/shared/records/identifiers";

import { ProError } from "../pro/errors.js";

type Operation = "search" | "save" | "monthly";
const expected = new Set([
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
const requestId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keep identifiers, input values and arbitrary error messages outside the property log boundary. */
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

/** Persist an actionable, allowlisted property failure in the existing administrator log stream. */
export const reportPropertyFailure = (
    operation: Operation,
    error: unknown,
    options: { status: number; signal?: AbortSignal },
): void => {
    if (
        options.signal?.aborted ||
        (error instanceof ProError && error.code === "cancelled")
    )
        return;
    const code = failureCode(error);
    const context: Record<string, unknown> = {};

    // Only trusted transport metadata is useful for correlating a hosted failure; never serialize the error itself.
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
            requestId.test(diagnostics.requestId)
        )
            context.upstreamRequestId = diagnostics.requestId;
    }
    const details: LogDetails = {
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
    if (expected.has(code)) logger.warn("property.failed", details);
    else logger.error("property.failed", details);
};
