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

/**
 * Reports an exception with metadata isolated to that event.
 *
 * @param error - The thrown value to report.
 * @param options - Optional scope metadata for this capture.
 *
 * @returns The SDK's event identifier for the capture.
 */
export const captureSentryException = (
    error: unknown,
    options: CaptureOptions = {},
): ReturnType<typeof captureException> =>
    withScope((scope) => {
        applyScopeOptions(scope, options);

        return captureException(error);
    });

/**
 * Reports a message with metadata isolated to that event.
 *
 * @param message - The diagnostic message to send.
 * @param options - Optional scope metadata for this capture.
 *
 * @returns The SDK's event identifier for the capture.
 */
export const captureSentryMessage = (
    message: string,
    options: CaptureOptions = {},
): ReturnType<typeof captureMessage> =>
    withScope((scope) => {
        applyScopeOptions(scope, options);

        return captureMessage(message);
    });

/**
 * Reads an error message for the caller and attempts to report the original thrown value.
 *
 * @param error - An exception, a message-bearing object or another thrown value.
 *
 * @returns The extracted message even if the reporting step fails.
 */
export const parseError = (error: unknown): string => {
    let message = "An error occurred";

    // Prefer the original message when a provider throws an error-shaped object
    if (error instanceof Error) {
        message = error.message;
    } else if (error && typeof error === "object" && "message" in error) {
        message = error.message as string;
    } else {
        message = String(error);
    }

    // Keep a reporting failure from replacing the message resolved above
    try {
        captureSentryException(error);
        log.error(`Parsing error: ${message}`);
    } catch (newError) {
        console.error("Error parsing error:", newError);
    }

    return message;
};

interface SentryScope {
    setContext(key: string, context: Record<string, unknown>): void;
    setExtra(key: string, extra: unknown): void;
    setFingerprint(fingerprint: string[]): void;
    setLevel(level: SeverityLevel): void;
    setTag(key: string, value: string): void;
}

/**
 * Writes supplied capture metadata to the event's isolated Sentry scope.
 *
 * @param scope - The scope created for a single report.
 * @param options - The metadata overrides supplied by the caller.
 */
const applyScopeOptions = (
    scope: SentryScope,
    options: CaptureOptions,
): void => {
    if (options.level) scope.setLevel(options.level);

    // Sentry tags are strings, while nullish values leave the tag unset
    for (const [key, value] of Object.entries(options.tags ?? {}))
        if (value !== undefined && value !== null)
            scope.setTag(key, String(value));

    // Keep structured context and additional details in their respective event fields
    for (const [key, value] of Object.entries(options.contexts ?? {}))
        scope.setContext(key, value);

    for (const [key, value] of Object.entries(options.extra ?? {}))
        scope.setExtra(key, value);

    // An empty fingerprint leaves Sentry's default event grouping in place
    if (options.fingerprint?.length) scope.setFingerprint(options.fingerprint);
};
