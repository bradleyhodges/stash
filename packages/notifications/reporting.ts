import "server-only";

import {
    type LogDetails,
    type SerializedError,
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";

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
 * SQL parameters, validation inputs and provider body/header fields are deliberately
 * excluded; stack frames remain useful without repeating a multiline private message.
 */
export const notificationFailureDetails = (
    error: unknown,
    context: NotificationFailureContext,
    privateValues: readonly string[] = [],
): LogDetails => {
    const privateStrings = [...new Set(privateValues.filter(Boolean))].sort(
        (left, right) => right.length - left.length,
    );
    /** Remove known message/destination values before the shared credential redactor. */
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
    /** Project only operational fields; never traverse arbitrary driver/provider data. */
    const project = (value: unknown, depth = 0): SerializedError => {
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
        if (typeof source.stack === "string")
            result.stack = [
                `${result.name}: ${message}`,
                ...source.stack
                    .split("\n")
                    .filter((line) => /^\s+at /.test(line))
                    .slice(0, 30)
                    .map(scrub),
            ].join("\n");
        if (depth < 3 && source.cause !== undefined)
            result.cause = project(source.cause, depth + 1);
        if (depth < 3 && Array.isArray(source.errors))
            result.errors = source.errors
                .slice(0, 10)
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
