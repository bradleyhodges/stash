import { captureException, captureMessage, withScope } from "@sentry/nextjs";

import { log } from "./log";

type SeverityLevel = "fatal" | "error" | "warning" | "log" | "info" | "debug";

interface CaptureOptions {
    contexts?: Record<string, Record<string, unknown>>;
    extra?: Record<string, unknown>;
    fingerprint?: string[];
    level?: SeverityLevel;
    tags?: Record<string, string | number | boolean | null | undefined>;
}

interface SentryScope {
    setContext(key: string, context: Record<string, unknown>): void;
    setExtra(key: string, extra: unknown): void;
    setFingerprint(fingerprint: string[]): void;
    setLevel(level: SeverityLevel): void;
    setTag(key: string, value: string): void;
}

const applyScopeOptions = (scope: SentryScope, options: CaptureOptions) => {
    if (options.level) {
        scope.setLevel(options.level);
    }

    for (const [key, value] of Object.entries(options.tags ?? {})) {
        if (value !== undefined && value !== null) {
            scope.setTag(key, String(value));
        }
    }

    for (const [key, value] of Object.entries(options.contexts ?? {})) {
        scope.setContext(key, value);
    }

    for (const [key, value] of Object.entries(options.extra ?? {})) {
        scope.setExtra(key, value);
    }

    if (options.fingerprint?.length) {
        scope.setFingerprint(options.fingerprint);
    }
};

export const captureSentryException = (
    error: unknown,
    options: CaptureOptions = {},
) =>
    withScope((scope) => {
        applyScopeOptions(scope, options);

        return captureException(error);
    });

export const captureSentryMessage = (
    message: string,
    options: CaptureOptions = {},
) =>
    withScope((scope) => {
        applyScopeOptions(scope, options);

        return captureMessage(message);
    });

export const parseError = (error: unknown): string => {
    let message = "An error occurred";

    if (error instanceof Error) {
        message = error.message;
    } else if (error && typeof error === "object" && "message" in error) {
        message = error.message as string;
    } else {
        message = String(error);
    }

    try {
        captureSentryException(error);
        log.error(`Parsing error: ${message}`);
    } catch (newError) {
        console.error("Error parsing error:", newError);
    }

    return message;
};
