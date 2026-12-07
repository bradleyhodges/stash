import "server-only";

import {
    type LogDetails,
    type SerializedError,
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";

const MAX_CAUSE_DEPTH = 3;

const MAX_NESTED_ERRORS = 10;

const MAX_STACK_FRAMES = 30;

export interface NotificationFailureContext {
    stage: string;
    deliveryId?: string;
    channel?: string;
    event?: string;
    attempt?: number;
    outcome?: string;
    retrySeconds?: number;
    retryScheduled?: boolean;
    providerStatus?: number;
}

export type NotificationFailureReporter = (details: LogDetails) => void;

/**
 * Keeps local error identities and causes without recording notification content.
 *
 * @param error - A failure from the notification pipeline.
 * @param context - Delivery identifiers, stage and retry outcome.
 * @param privateValues - Credentials, destinations and message fields to redact.
 *
 * @returns Structured log details with a bounded error cause tree.
 */
export const notificationFailureDetails = (
    error: unknown,
    context: NotificationFailureContext,
    privateValues: readonly string[] = [],
): LogDetails => {
    // Redact the most specific values first when two sensitive strings overlap
    const privateStrings = [...new Set(privateValues.filter(Boolean))].sort(
        (left, right) => right.length - left.length,
    );

    /** Removes message values and PII before the shared credential redactor runs. */
    const scrub = (text: string): string => {
        let output = text;
        for (const value of privateStrings)
            output = output.replaceAll(value, "[redacted]");

        return output
            .replace(/https?:\/\/[^\s)]+/gi, "[redacted URL]")
            .replace(
                /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
                "[redacted email]",
            )
            .replace(/\+[1-9]\d{7,14}\b/g, "[redacted phone]");
    };

    /** Projects operational fields without traversing arbitrary driver or provider payloads. */
    const project = (value: unknown, depth: number = 0): SerializedError => {
        if (!value || typeof value !== "object")
            return {
                name: typeof value,
                message:
                    typeof value === "string"
                        ? scrub(value)
                        : "Notification operation failed",
            };

        const source = value as Record<string, unknown>;
        const name = typeof source.name === "string" ? source.name : "Error";
        const sourceMessage =
            typeof source.message === "string" ? source.message : "";

        // Replace known private error formats wholesale before recording their safe metadata
        const message =
            name === "ZodError" || name === "SyntaxError"
                ? "Notification input validation failed"
                : /^Failed query:|\nparams:/i.test(sourceMessage) ||
                    (typeof source.query === "string" &&
                        sourceMessage.includes(source.query)) ||
                    (typeof source.sql === "string" &&
                        sourceMessage.includes(source.sql))
                  ? "Notification database operation failed"
                  : "body" in source || "response" in source
                    ? "Notification provider operation failed"
                    : sourceMessage
                      ? scrub(sourceMessage)
                      : "Notification operation failed";
        const result: SerializedError = { name: scrub(name), message };
        if (typeof source.code === "string") result.code = scrub(source.code);
        if (typeof source.status === "number") result.status = source.status;
        if (typeof source.errno === "number")
            result.errno = String(source.errno);
        if (typeof source.syscall === "string")
            result.syscall = scrub(source.syscall);

        // Keep only stack frames because a stack header can repeat a private multiline message
        if (typeof source.stack === "string")
            result.stack = [
                `${result.name}: ${message}`,
                ...source.stack
                    .split("\n")
                    .filter((line) => /^\s+at /.test(line))
                    .slice(0, MAX_STACK_FRAMES)
                    .map(scrub),
            ].join("\n");

        // Limit depth and breadth so cycles or large aggregate errors cannot expand indefinitely
        if (depth < MAX_CAUSE_DEPTH && source.cause !== undefined)
            result.cause = project(source.cause, depth + 1);
        if (depth < MAX_CAUSE_DEPTH && Array.isArray(source.errors))
            result.errors = source.errors
                .slice(0, MAX_NESTED_ERRORS)
                .map((item) => project(item, depth + 1));

        return result;
    };

    return safeLogDetails({
        ...safeErrorDetails(project(error)),
        operation: `notification.${context.stage}`,
        source: "core.notifications",
        context,
    });
};

/** Writes administrator-only diagnostics while delivery records retain fixed codes. */
export const reportNotificationFailure = (
    error: unknown,
    context: NotificationFailureContext,
    privateValues: readonly string[] = [],
    report: NotificationFailureReporter = (details) =>
        coreApplicationLogger().error("notification.failed", details),
): void => {
    report(notificationFailureDetails(error, context, privateValues));
};
