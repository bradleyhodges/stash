import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";
import type { FastifyRequest } from "fastify";
import { captureCoreIssue } from "./reporting.js";

/** Preserve administrator diagnostics in the same bounded stream consumed by Settings. */
export const reportCoreFailure = (
    event: "jobs.failed" | "service.failed",
    operation: string,
    error?: unknown,
    details: LogDetails = {},
    level: "warn" | "error" = "error",
): void => {
    // Connectivity, readiness and provider warnings remain administrator diagnostics
    if (
        level === "error" &&
        operation !== "core_dependency" &&
        operation !== "next_proxy"
    )
        captureCoreIssue(error);

    coreApplicationLogger()[level](event, {
        ...safeErrorDetails(error),
        ...details,
        operation,
        source: "core",
    });
};

/** Record route identity without copying credentials, request bodies or query strings. */
export const reportCoreRequestFailure = (
    operation: string,
    error: unknown,
    request: FastifyRequest,
    status: number,
    context?: Record<string, unknown>,
): void => {
    reportCoreFailure("service.failed", operation, error, {
        method: request.method,
        route: request.routeOptions.url,
        status,
        context: { ...context, requestId: request.id },
    });
};
