import { initializeSentry } from "@repo/observability/instrumentation";
import * as Sentry from "@sentry/nextjs";

export const register = async () =>
    initializeSentry({
        app: "api",
        defaultTracesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.3,
        defaultProfilesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.15,
    });

export const onRequestError = Sentry.captureRequestError;
