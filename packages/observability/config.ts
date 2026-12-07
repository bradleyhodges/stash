import type { init } from "@sentry/nextjs";
import { keys } from "./keys";

const TRACE_PROPAGATION_TARGETS = [
    /^\/api\//,
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/api\//,
];

export type ObservabilityApp = "api" | "portal" | "www" | (string & {});

export interface ObservabilityOptions {
    app: ObservabilityApp;
    defaultTracesSampleRate?: number;
    defaultProfilesSampleRate?: number;
    defaultReplaysSessionSampleRate?: number;
    defaultReplaysOnErrorSampleRate?: number;
}

interface CommonSentryOptions {
    dsn: string | undefined;
    environment: string | undefined;
    release: string | undefined;
    sendDefaultPii: boolean;
    debug: boolean;
    enableLogs: boolean;
    tracesSampleRate: number;
    tracePropagationTargets: RegExp[];
    initialScope: { tags: { app: ObservabilityApp; runtime: string } };
    beforeSend: ReturnType<typeof enrichEvent>;
    beforeSendSpan: ReturnType<typeof enrichSpan>;
}

/**
 * Builds the Sentry configuration shared by browser, Node.js and edge runtimes.
 *
 * @param options - The app identifier and fallback trace sampling rate.
 *
 * @returns Shared options that keep default PII collection disabled and tag telemetry by runtime.
 */
export const getCommonSentryOptions = ({
    app,
    defaultTracesSampleRate = process.env.NODE_ENV === "development" ? 1 : 0.1,
}: ObservabilityOptions): CommonSentryOptions => {
    // Read private overrides only on the server so the same configuration can run in a browser
    const resolvedEnv = env();
    const serverRuntime = isServerRuntime();

    return {
        dsn: resolvedEnv.NEXT_PUBLIC_SENTRY_DSN,
        environment: getRuntimeEnvironment(),
        release: appRelease(
            app,
            serverRuntime ? resolvedEnv.SENTRY_RELEASE : undefined,
        ),
        sendDefaultPii: false,
        debug: truthy(
            (serverRuntime ? resolvedEnv.SENTRY_DEBUG : undefined) ||
                resolvedEnv.NEXT_PUBLIC_SENTRY_DEBUG,
        ),
        enableLogs: truthy(
            (serverRuntime ? resolvedEnv.SENTRY_ENABLE_LOGS : undefined) ||
                resolvedEnv.NEXT_PUBLIC_SENTRY_ENABLE_LOGS,
        ),
        tracesSampleRate: numberFromEnv(
            (serverRuntime
                ? resolvedEnv.SENTRY_TRACES_SAMPLE_RATE
                : undefined) ||
                resolvedEnv.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
            defaultTracesSampleRate,
        ),
        // Restrict outgoing trace headers to application API calls and local development
        tracePropagationTargets: [...TRACE_PROPAGATION_TARGETS],
        initialScope: {
            tags: {
                app,
                runtime: process.env.NEXT_RUNTIME || "browser",
            },
        },
        beforeSend: enrichEvent(app),
        beforeSendSpan: enrichSpan(app),
    };
};

/**
 * Resolves browser replay sampling independently for ordinary sessions and sessions with errors.
 *
 * @param options - The fallback replay rates when the public environment omits them.
 *
 * @returns The session and error replay rates used by the browser integration.
 */
export const getClientSampleRates = ({
    defaultReplaysSessionSampleRate = process.env.NODE_ENV === "development"
        ? 1
        : 0.05,
    defaultReplaysOnErrorSampleRate = 1,
}: ObservabilityOptions): {
    replaysSessionSampleRate: number;
    replaysOnErrorSampleRate: number;
} => {
    const resolvedEnv = env();

    return {
        replaysSessionSampleRate: numberFromEnv(
            resolvedEnv.NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
            defaultReplaysSessionSampleRate,
        ),
        replaysOnErrorSampleRate: numberFromEnv(
            resolvedEnv.NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
            defaultReplaysOnErrorSampleRate,
        ),
    };
};

/**
 * Resolves the Node.js profiling rate from the private environment.
 *
 * @param options - The fallback profiling rate when the private environment omits it.
 *
 * @returns The configured profile sampling rate, which can be zero to disable profiling.
 */
export const getServerSampleRates = ({
    defaultProfilesSampleRate = process.env.NODE_ENV === "development"
        ? 1
        : 0.1,
}: ObservabilityOptions): { profilesSampleRate: number } => {
    const resolvedEnv = env();

    return {
        profilesSampleRate: numberFromEnv(
            resolvedEnv.SENTRY_PROFILES_SAMPLE_RATE,
            defaultProfilesSampleRate,
        ),
    };
};

const env = () => keys();

const isServerRuntime = (): boolean => typeof window === "undefined";

/**
 * Resolves the Sentry environment before falling back to deployment or build settings.
 *
 * @returns The first available environment name for the current runtime.
 */
const getRuntimeEnvironment = (): string | undefined =>
    (isServerRuntime() ? env().SENTRY_ENVIRONMENT : undefined) ||
    env().NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV;

/**
 * Qualifies the configured release or deployment commit with its app identifier.
 *
 * @param app - The app that owns the release.
 * @param explicit - The release configured for the current server runtime.
 *
 * @returns The app-qualified release or `undefined` when no release is available.
 */
const appRelease = (
    app: ObservabilityApp,
    explicit?: string,
): string | undefined => {
    const detected =
        explicit ||
        process.env.SENTRY_RELEASE ||
        process.env.NEXT_PUBLIC_SENTRY_RELEASE ||
        process.env.VERCEL_GIT_COMMIT_SHA;

    return detected ? `${app}@${detected}` : undefined;
};

const truthy = (value: string | undefined): boolean =>
    value === "1" || value?.toLowerCase() === "true";

/**
 * Reads a numeric sampling override and clamps finite values to the supplied interval.
 *
 * @param value - The raw environment value.
 * @param fallback - The rate to use for absent or non-finite input.
 * @param min - The inclusive lower bound for a valid override.
 * @param max - The inclusive upper bound for a valid override.
 *
 * @returns The clamped override or the fallback.
 */
const numberFromEnv = (
    value: string | undefined,
    fallback: number,
    min: number = 0,
    max: number = 1,
): number => {
    if (!value) return fallback;

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;

    return Math.min(max, Math.max(min, parsed));
};

interface MutableSentryEvent {
    contexts?: Record<string, unknown>;
    tags?: Record<string, unknown>;
}

interface SentryEventHint {
    originalException?: unknown;
}

/**
 * Creates a Sentry event hook that retains existing tags and contexts.
 *
 * @param app - The app that reported the event.
 *
 * @returns A hook that adds app and runtime tags and records the original exception name when available.
 */
const enrichEvent =
    (app: ObservabilityApp) =>
    <TEvent extends MutableSentryEvent>(
        event: TEvent,
        hint: SentryEventHint,
    ): TEvent => {
        event.tags = {
            ...event.tags,
            app,
            runtime: process.env.NEXT_RUNTIME || "browser",
        };

        // Record the exception class without adding another copy of the exception message
        if (hint.originalException instanceof Error) {
            event.contexts = {
                ...event.contexts,
                exception: {
                    name: hint.originalException.name,
                },
            };
        }

        return event;
    };

type SentrySpan = Parameters<
    NonNullable<Parameters<typeof init>[0]["beforeSendSpan"]>
>[0];

/**
 * Creates a span hook that keeps existing attributes and associates spans with the reporting runtime.
 *
 * @param app - The app that reported the span.
 *
 * @returns The Sentry hook for annotating outgoing spans.
 */
const enrichSpan =
    (app: ObservabilityApp) =>
    (span: SentrySpan): SentrySpan => {
        span.attributes = {
            ...span.attributes,
            "app.name": app,
            "app.runtime": process.env.NEXT_RUNTIME || "browser",
        };

        return span;
    };
