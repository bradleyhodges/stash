import { initializeSentry } from "@repo/observability/instrumentation";
import * as Sentry from "@sentry/nextjs";

export const register = async () => {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { applicationLogger } = await import(
            "@repo/observability/server"
        );
        applicationLogger().info("application.started", {
            operation: "startup",
        });
    }
    await initializeSentry({
        app: "portal",
        defaultTracesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.2,
        defaultProfilesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.1,
    });
};

export const onRequestError: typeof Sentry.captureRequestError = async (
    ...args
) => {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const [{ applicationLogger }, { safeErrorDetails }] = await Promise.all(
            [
                import("@repo/observability/server"),
                import("@repo/observability/log-record"),
            ],
        );
        applicationLogger().error("request.failed", {
            ...safeErrorDetails(args[0]),
            operation: "request",
            method: args[1].method,
        });
    }
    return Sentry.captureRequestError(...args);
};
