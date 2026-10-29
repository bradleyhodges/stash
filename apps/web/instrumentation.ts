import { initializeSentry } from "@repo/observability/instrumentation";
import * as Sentry from "@sentry/nextjs";

export const register = async () => {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        // Map logged stack frames from server chunks back to source files and lines.
        process.setSourceMapsEnabled?.(true);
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
        const [error, request, context] = args;
        applicationLogger().error("request.failed", {
            ...safeErrorDetails(error),
            operation: "request",
            method: request.method,
            // Query strings can carry tokens; the route and stack locate the failure.
            path: request.path.split("?")[0],
            route: context.routePath,
            routeType: context.routeType,
            source: context.routerKind,
        });
    }

    return Sentry.captureRequestError(...args);
};
