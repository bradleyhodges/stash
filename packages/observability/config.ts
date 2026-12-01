import type { init } from "@sentry/nextjs";

import { keys } from "./keys";

export type ObservabilityApp = "api" | "portal" | "www" | (string & {});

export interface ObservabilityOptions {
    app: ObservabilityApp;
    defaultTracesSampleRate?: number;
    defaultProfilesSampleRate?: number;
    defaultReplaysSessionSampleRate?: number;
    defaultReplaysOnErrorSampleRate?: number;
}

const env = () => keys();
const isServerRuntime = () => typeof window === "undefined";

const truthy = (value: string | undefined) =>
    value === "1" || value?.toLowerCase() === "true";

const numberFromEnv = (
    value: string | undefined,
    fallback: number,
    min = 0,
    max = 1,
) => {
    if (!value) return fallback;

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;

    return Math.min(max, Math.max(min, parsed));
};

const appRelease = (app: ObservabilityApp, explicit?: string) => {
    const detected =
        explicit ||
        process.env.SENTRY_RELEASE ||
        process.env.NEXT_PUBLIC_SENTRY_RELEASE ||
        process.env.VERCEL_GIT_COMMIT_SHA;

    return detected ? `${app}@${detected}` : undefined;
};

interface MutableSentryEvent {
    contexts?: Record<string, unknown>;
    tags?: Record<string, unknown>;
}

interface SentryEventHint {
    originalException?: unknown;
}
type SentrySpan = Parameters<
    NonNullable<Parameters<typeof init>[0]["beforeSendSpan"]>
>[0];

const enrichEvent =
    (app: ObservabilityApp) =>
    <TEvent extends MutableSentryEvent>(
        event: TEvent,
        hint: SentryEventHint,
    ) => {
        event.tags = {
            ...event.tags,
            app,
            runtime: process.env.NEXT_RUNTIME || "browser",
        };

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

const enrichSpan = (app: ObservabilityApp) => (span: SentrySpan) => {
    span.attributes = {
        ...span.attributes,
        "app.name": app,
        "app.runtime": process.env.NEXT_RUNTIME || "browser",
    };

    return span;
};

const getRuntimeEnvironment = () =>
    (isServerRuntime() ? env().SENTRY_ENVIRONMENT : undefined) ||
    env().NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV;

export const getCommonSentryOptions = ({
    app,
    defaultTracesSampleRate = process.env.NODE_ENV === "development" ? 1 : 0.1,
}: ObservabilityOptions) => {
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
        tracePropagationTargets: [
            "localhost",
            /^\/api\//,
            /^https:\/\/([a-z0-9-]+\.)?aura\.lan\.creditcorp\.com\.au\//,
            /^https:\/\/([a-z0-9-]+\.)?sidecar\.lan\.creditcorp\.com\.au\//,
            /^https:\/\/([a-z0-9-]+\.)?portal\.lan\.creditcorp\.com\.au\//,
            /^https:\/\/([a-z0-9-]+\.)?catalyst\.lan\.creditcorp\.com\.au\//,
            /^https:\/\/([a-z0-9-]+\.)*lan\.creditcorp\.com\.au\//,
            /^https:\/\/([a-z0-9-]+\.)*creditcorp\.com\.au\//,
        ],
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

export const getClientSampleRates = ({
    defaultReplaysSessionSampleRate = process.env.NODE_ENV === "development"
        ? 1
        : 0.05,
    defaultReplaysOnErrorSampleRate = 1,
}: ObservabilityOptions) => {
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

export const getServerSampleRates = ({
    defaultProfilesSampleRate = process.env.NODE_ENV === "development"
        ? 1
        : 0.1,
}: ObservabilityOptions) => {
    const resolvedEnv = env();

    return {
        profilesSampleRate: numberFromEnv(
            resolvedEnv.SENTRY_PROFILES_SAMPLE_RATE,
            defaultProfilesSampleRate,
        ),
    };
};
